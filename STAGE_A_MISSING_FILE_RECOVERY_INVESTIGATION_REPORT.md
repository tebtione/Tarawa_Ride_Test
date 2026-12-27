# Stage A Missing-File Recovery Investigation

## Decision

**NO-GO for device recovery and retesting.** The Stage A blocker analysis, device-state verification report, checksum sidecar, and associated replacement helpers and three regression tests were not located. No restoration or reconstruction was performed. The previously reported dropped arguments, time-zone comparison defect, and three passing helper tests are operator-supplied historical findings; the underlying files and results could not be independently verified here.

## Search Scope And Limits

- Searched the current workspace and its report, test, evidence, and protected-backup directories for relevant filenames; searched project Markdown and source content for the requested failure, helper, verification, time-zone, and monotonic-deadline terms. The current safety supervisor and tests contain monotonic-deadline code; no matching Stage A replacement or independently recorded three-test result was found.
- Inspected current Git tracked, untracked, and ignored paths; all reachable local branch history and commit pathnames; reflogs; stash list; and unreachable objects. No stash entries or unreachable commits were found. Twenty-four unreachable trees contained no relevant recovery paths; all 146 unreachable blobs were at most 1 MiB and their raw SHA-256 hashes did not match either expected missing report hash.
- Searched `C:\Users\tebak\OneDrive\Desktop\Tarawa-Ride`, `C:\tarawa-ride`, `C:\Users\tebak\OneDrive\Desktop\Tarawa_Migration_Backups`, `C:\Tarawa_Ride_Migration_Backups`, and `C:\TarawaRehearsal` for recovery-related filenames. Also checked for Tarawa-named copies in `C:\Users\tebak\OneDrive\Documents\GitHub` and for Tarawa-named directories at `C:\`. The other Git copy's reachable branches and history were checked. Migration backup listings contained database dumps; their contents were not opened.
- Filename searches excluded dependency, generated build, distribution, and Git-object directories; the current workspace's ignored Git paths were separately checked for recovery-related names, and Git objects were examined as described above. Unavailable or inaccessible locations and other unrecognized copies cannot be ruled out. No cloud-only file was deliberately downloaded; candidate files marked offline or recall-on-data-access were not hashed.

## Workspace And Git

- Workspace and Git root: `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`.
- Branch: `main`; commit: `d22fec76b8be30b992edc3ea1527d0f04d04841e`; local `origin/main` points to the same commit. No fetch was performed.
- Before creating this report, the only non-ignored change was untracked `STAGE_A_OFFLINE_CONTINUATION_BLOCKER_REPORT.md`; this investigation report is also newly created and untracked. No other worktree changes were reported.
- The available remediation reports, recovery authorization proposal, existing safety supervisor/module, and existing safety test are tracked. The specific Stage A replacement helpers and their tests were not identified in the worktree, reachable history, reflog, or a stash. The files may have existed elsewhere; absence from the searched locations is not proof of their original location or deletion.
- The separate local project `C:\Users\tebak\OneDrive\Desktop\Tarawa-Ride` is on `main` at `f5514fcbdf5dd6c7e8c3ba2073d55acfdd1587f4`. It is a different checkout, but the path and commit of the workspace used for the missing Stage A work are unknown, so a difference from that particular workspace cannot be established.

## File Inventory

All listed files below are in the current workspace. Times are last-modification timestamps in UTC. A hash match means an expected SHA-256 was supplied; `no baseline` means no expected hash was supplied for that individual file, not that its provenance is verified.

| Absolute path and filename | Bytes | Modified UTC | SHA-256 | Comparison |
| --- | ---: | --- | --- | --- |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\STAGE_A_OFFLINE_CONTINUATION_BLOCKER_REPORT.md` | 2698 | `2026-12-27T04:56:09.2796106Z` | `3F302E61C0486F63E67506AC569D40D5F4F2ADC45DD09F7527BC837560AF0E28` | Matches latest blocker report |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\TARAWA_RIDE_OFFLINE_REMEDIATION_FINAL_REPORT.md` | 12855 | `2026-12-26T18:55:42.7199711Z` | `D7CD170E8ADEA72529A268D4C5AEE08889A8D9E54A8696A6D600C28B5F75226A` | Matches consolidated remediation report |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\UTAH_DEVICE_STATE_RECOVERY_AUTHORIZATION_PROPOSAL.md` | 5217 | `2026-12-26T18:55:42.7199711Z` | `DA54FB69554A2C94EBCB3C242F16AC78F30A66F06E7876C6BFFE632D4435DCAE` | Matches recovery authorization proposal |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\ANDROID_NATIVE_LAYOUT_AND_TEST_SAFETY_REMEDIATION_REPORT.md` | 13172 | `2026-12-26T15:59:08.2202734Z` | `522126EABB823DDE35C2DE181D789CA3B247BEACB1ADC43ACF78ED558D959BB2` | No baseline supplied |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\UTAH_COUNTY_30_MINUTE_DEVICE_RETEST_FINAL_REPORT.md` | 12168 | `2026-12-26T16:44:21.2723237Z` | `9E87B3CEB8F6DE56646E2724F1CCB4C8C43BEF1C1562BD4ED12B316A16399475` | No baseline supplied |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs` | 56155 | `2026-12-26T17:56:51.6782388Z` | `536994D2DB61630625D90B176CF642033D519D8207FFCCA1441A84ED5AAE3675` | Existing supervisor; not the recovered replacement; no baseline supplied |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\ANDROID_SYNTHETIC_TEST_SAFETY.psm1` | 3107 | `2026-12-26T08:38:38.1742737Z` | `45E65DB641500C402412553E541BCFD58BA40233D4E82C35DCDFC38D8BF164DB` | Existing safety module; not the recovered replacement; no baseline supplied |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\tests\androidSyntheticTestSafety.test.mjs` | 22636 | `2026-12-26T17:54:52.3213699Z` | `9B1393694C1F891FFFF42077BB25F9FA59A1CD45ADC4B6CDD27DA334053D9EBB` | Existing safety tests; not the missing three-test evidence; no baseline supplied |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\tests\androidSyntheticLayout.test.mjs` | 3690 | `2026-12-26T17:02:18.0243133Z` | `295744E47B3177EB531D3D11B60423D747526F0B9188D92636892B92EBED7860` | Adjacent layout tests; no baseline supplied |

The authorization proposal is only a proposal, not permission to interact with a device. The existing supervisor and safety module include device-changing cleanup behavior and must not be presented as a completed read-only Stage A runner.

## Missing Artifacts

- `STAGE_A_RECOVERY_BLOCKER_ANALYSIS_REPORT.md`, expected SHA-256 `6CB44566FD3E1DA6DDD6767C8A74CE729E177603112C9CB44ECAFB35E11E1E41`.
- `DEVICE_STATE_RECOVERY_VERIFICATION_REPORT.md`, expected SHA-256 `BD573D94C9228AF7A011CF4D26CBB177EEEE8804248120C13A7E8025B67D1E2B`.
- `DEVICE_STATE_RECOVERY_VERIFICATION_REPORT.sha256.txt`.
- Replacement helper source, exact filenames and invocation contract, and the three corresponding regression tests and their recorded outputs. The historical report contents, command specifications, and prior workspace identity are also unavailable.

## APK

- Absolute path: `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\android-offline\app\build\outputs\apk\debug\app-debug.apk`.
- Size: `19,752,062` bytes; modified UTC `2026-12-26T18:09:59.5098302Z`.
- SHA-256: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`; matches expected.
- The earlier blocker report records the locally verified package and signature. This investigation did not rebuild, install, or launch the APK.

## Proposed Offline Reconstruction, Not Started

1. Prefer obtaining the original reports and helpers from the operator. Hash each supplied report before treating it as recovered, and compare file metadata and contents without replacing current files. Request separate approval before copying or restoring anything.
2. If originals remain unavailable and the operator approves reconstruction, document the new implementation as reconstructed, not recovered. Use the matched consolidated report and proposal, existing safety code and tests, and explicitly labeled operator-supplied findings as inputs; do not infer missing command specifications or fabricate historical outputs.
3. Design a separate default-off, read-only verification runner with exact argument arrays, an explicit query allowlist, monotonic remaining-time bounds, UTC evidence timestamps, fresh run IDs, fresh process and watchdog identity, sanitized evidence, and fail-closed PASS/FAIL/INCONCLUSIVE results. Do not reuse the existing supervisor's device-changing cleanup paths.
4. Validate exclusively with mocks, including argument boundaries, clock offsets and deadlines, timeout/failure, identity ambiguity, PID reuse, missing evidence, network-isolation failures, unauthorized commands, and report integrity. Then run applicable focused and full offline tests and TypeScript/lint checks under the existing service-access restrictions.
5. Only after successful offline validation and separate review may the operator consider a new, explicit, time-limited, read-only device authorization. Connection alone and expired approvals confer no permission. Exact executable device-retest instructions must wait until the runner and its allowlist have been reviewed.

## Operator Instructions

1. Provide the original Stage A reports, checksum sidecar, replacement helpers, tests, and previous workspace location if available; do not overwrite existing project files.
2. If the originals cannot be supplied, explicitly approve offline reconstruction before any implementation begins.
3. Keep the phone untouched and do not authorize a live retest until the reconstructed or recovered runner has passed offline validation and received separate read-only approval.

## Safety And Report Digest

No ADB commands, physical-device interaction, APK rebuild or deployment, process termination, connectivity changes, live Firebase, PostgreSQL, or payment access, Git reset/checkout/clean, or restoration was performed. No tests were run during this read-only investigation. This report is the only file created for the investigation. Its SHA-256 is calculated after creation and supplied externally because including the digest in the file itself would change the digest.