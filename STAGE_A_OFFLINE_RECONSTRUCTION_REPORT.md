# Stage A Offline Reconstruction Report

## Decision

**NO-GO for physical-device verification or recovery.** The new implementation is reconstructed, not a recovered historical artifact. It is an offline, fixture-only verification engine; it does not contain a real device transport, real Android output parsers, or a real local-process identity provider. Mock results do not establish device state. Completing and independently reviewing those live integrations requires additional work; this report does not authorize or direct any device interaction.

## Inputs And Worktree

- The missing-file investigation, consolidated remediation report, and recovery authorization proposal matched their supplied SHA-256 values `D6021F59A201FB44F0722EE61E46263C4884F967215B7A1827FEF1CC8107FD82`, `D7CD170E8ADEA72529A268D4C5AEE08889A8D9E54A8696A6D600C28B5F75226A`, and `DA54FB69554A2C94EBCB3C242F16AC78F30A66F06E7876C6BFFE632D4435DCAE`, respectively.
- At start, Git branch `main` had two untracked prior reports: `STAGE_A_MISSING_FILE_RECOVERY_INVESTIGATION_REPORT.md` and `STAGE_A_OFFLINE_CONTINUATION_BLOCKER_REPORT.md`. These remain untouched. Only new files were created for this reconstruction; no existing source file was modified, so no pre-modification backup of an existing file was needed.
- Existing `ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs`, `ANDROID_SYNTHETIC_TEST_SAFETY.psm1`, and `tests\androidSyntheticTestSafety.test.mjs` remained unchanged at SHA-256 `536994D2DB61630625D90B176CF642033D519D8207FFCCA1441A84ED5AAE3675`, `45E65DB641500C402412553E541BCFD58BA40233D4E82C35DCDFC38D8BF164DB`, and `9B1393694C1F891FFFF42077BB25F9FA59A1CD45ADC4B6CDD27DA334053D9EBB`, respectively.

## Reconstructed Components

| Absolute path | SHA-256 | Role |
| --- | --- | --- |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\STAGE_A_RECONSTRUCTED_VERIFIER.mjs` | `0744E2A124C038E3F598135DB2827A6E8B5445C958F82F25236604499E1A482E` | Fixture-only verification and report-persistence implementation |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\tests\stageAReconstructedVerifier.test.mjs` | `CA2797CFA2CAAD201CF0DEECDD38924099C4CE3549736F59398063DBB3438A0D` | New mock-only regression tests |

This report is `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\STAGE_A_OFFLINE_RECONSTRUCTION_REPORT.md`. Its external checksum is in the separately created `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\STAGE_A_OFFLINE_RECONSTRUCTION_REPORT.sha256.txt`; it is not embedded in this file because that would change the file's digest.

## Implementation And Safety Controls

- The engine accepts only its own scripted mock transport, with no executable path or real-device fallback. The mock transport validates the exact argument array and boundaries against a fixture; the verifier separately compares returned arguments and status. Fixed query templates reject unlisted actions and unsafe device serial or APK path characters. A local mock evidence label containing spaces and shell metacharacters is passed as one inert argument, never to a shell.
- A fresh explicit read-only approval fixture must specify the serial, model, build fingerprint, reference, and time-zone-aware approval window of at most five minutes. Run IDs are unique. The verification deadline and per-query timeouts use monotonic elapsed time and are bounded by the remaining approval and session duration; evidence timestamps use UTC. A backward monotonic clock fails closed.
- Structured fixtures are checked for a single connected device, matching model and fingerprint, original and synthetic package identities and UIDs, installed synthetic APK hash, two identical fresh process snapshots with package, UID, boot ID, start ticks, PID and command line, and current process absence consistent with cleanup evidence.
- Isolation requires affirmative evidence for airplane mode, disabled radios, no default network or route, no VPN or tethering, and no forward/reverse mappings. Missing evidence is INCONCLUSIVE; explicit negative isolation evidence is FAIL.
- The engine reuses the existing pure heartbeat-health helper. Fixture watchdog identity requires matching PID, run ID, instance token and monotonic start, a fresh heartbeat, matching action/hard deadline records, and matching verified cleanup evidence. A historical PID by itself cannot produce PASS.
- Reports contain only a unique run ID, UTC timestamps, classification, per-check statuses, process count and simulation markers, not raw query output, device serial, build fingerprint, tokens, or evidence labels. Missing or malformed data is INCONCLUSIVE; mismatches and explicit failures may be FAIL. Invalid startup approval can be persisted as INCONCLUSIVE. Persistence failure returns INCONCLUSIVE rather than a successful persisted result.
- Per-run JSON and external SHA-256 files use exclusive temporary creation and exclusive hard-link publication; existing target files are not replaced. The two files are individually atomic, not an atomic pair: a report without its matching checksum must be treated as incomplete. The checksum verifies file integrity, not authenticity.
- No cleanup, installation, launch, force-stop, uninstall, data clearing, radio change, process termination, or physical-device interaction is implemented or performed by this mock engine.

## Offline Validation

- Focused mock regression suite: **12 passed, 0 failed**. The final reconstructed suite was then repeated three times: **12 passed, 0 failed in each run**.
- Cases cover exact arguments, spaces and special characters, dropped/reordered/malformed arguments, clock offsets and wall-clock changes, monotonic rollback and expiry, timeouts, missing/multiple/wrong devices, missing/wrong package and APK identity, PID reuse/restarts, malformed evidence, isolation failure, unauthorized operations, historical watchdog PID reuse, missing heartbeat/cleanup, persistence failure, full mock success, and false-PASS prevention.
- Applicable offline repository suite: **170 reported; 165 passed, 5 skipped, 0 failed**. The five skipped cases require isolated PostgreSQL/authentication environments: one isolated authentication suite and four rehearsal authentication cases. Both enabling environment flags were explicitly set to `0`; no database was contacted.
- Nine additional legacy test cases were excluded by test-name filter and therefore are not included in the 170: four child-watchdog cases whose cleanup may kill processes, the legacy log-capture and production-supervisor entry cases, and three tests that deliberately exit child processes. Two entire Windows/live-launcher test files were conservatively excluded: 16 Windows restricted-rehearsal cases and three credential-launcher cases, because their harnesses include process-control or live-mode launcher paths. These exclusions preserve the explicit safety restrictions and are not represented as passes.
- `npm run lint` passed; the configured lint command is `tsc --noEmit`. VS Code diagnostics reported no errors in the new files. No separate lint implementation is configured.
- Review confirmed that only the built-in fixture transport can be called, command templates cannot select changing actions, persistence refuses contradictory PASS reports, and the previous safety supervisor's device-changing entry points were not invoked. These are offline code and mock checks, not a live-device security assessment.

## APK Preservation

- Absolute path: `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\android-offline\app\build\outputs\apk\debug\app-debug.apk`.
- Size: `19,752,062` bytes; SHA-256 `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`; last modified UTC `2026-12-26T18:09:59.5098302Z`.
- These values match the prior verification. The existing APK was not rebuilt, installed, or launched.

## Limitations And Next Steps

- Fixture argument echo confirms the mock contract only; it cannot establish real operating-system or Android shell argument boundaries. Real Android package, process, APK, and isolation output parsing and trustworthy local watchdog identity are unimplemented and unverified. In particular, mock structured booleans are not device evidence, and no current process identity or isolation state has been established.
- The fixture engine only reports minimal classifications, so the detailed input evidence cannot be independently audited from its JSON alone. A live-capable design would need reviewed, privacy-preserving, provenance-bound evidence, independently validated command invocation and parsing, and a reviewed report-consumption rule that requires both report and checksum.
- Do not use any existing device-changing supervisor path as a substitute for the missing live adapter. Complete and review the live-capable read-only integration and its mocked tests offline first; obtain a separate fresh approval before any device command. The physical recovery and ride retest remain NO-GO.

## Separate Proposed Read-Only Authorization

**Proposal only; not approved and not usable until a live-capable runner has been implemented and reviewed.** The operator should independently confirm and explicitly fill in all fields:

- Authorizing person and unique approval reference: ____________________
- Approved device serial, expected model, and expected build fingerprint: ____________________
- Approved original package `com.tarawaride.app` and synthetic package `com.tarawaride.app.offline`; approved installed APK SHA-256 `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`.
- Explicitly approved read-only identity, package/process, isolation, and local watchdog/evidence queries, after review of their exact implementation: ____________________
- Approval start and expiration with time zone, no longer than five minutes: ____________________
- Restrictions: no install, launch, force-stop, uninstall, data clearing, permission/radio change, process termination, or live Firebase/PostgreSQL/payment access. No historical PID or expired approval is authority. Stop on identity mismatch, timeout, failed isolation, missing evidence, or ambiguous results.

The operator should keep the phone untouched and separately approve any later read-only interaction only after the remaining implementation and review are complete. No executable device-retest instructions are provided because no live-capable runner is available.