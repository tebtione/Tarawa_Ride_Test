# Stage A Transport And Parser Readiness Report

## Decision

**NO-GO for seeking or executing a physical-device Stage A verification yet.** The read-only transport, parser candidates, Windows watchdog observer, and fixture integration were implemented offline, but live-readiness is not established. The integrated live entry point is deliberately gated and returns INCONCLUSIVE before querying the device because the completeness and layout of actual target-Android connectivity evidence have not been independently validated. The requested confirmation that the live implementation is complete cannot be made.

The synthetic end-to-end fixture passes. It is not evidence about the phone or the historical watchdog. A separate fresh operator authorization remains necessary after the remaining offline review and validation; this task did not grant one.

## Preflight And Files

The reconstruction report SHA-256 matched `017C7A7F8FD25FB0CCCA0AFBFF32305C5C60CB0A80B1CC143D7EC74E9559323A`, and the missing-file investigation matched `D6021F59A201FB44F0722EE61E46263C4884F967215B7A1827FEF1CC8107FD82`. Git was on `main`; existing Stage A reports, verifier, and verifier test were untracked and preserved. No existing source file was modified, so no pre-modification backup of an existing source file was required.

All paths below are absolute. These are new files, not recovered historical artifacts.

| File | SHA-256 |
| --- | --- |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\STAGE_A_READ_ONLY_TRANSPORT.mjs` | `63AC0D70C0256C2EDAF2CF71300D4E60FF83585E35D7EA440DE539DDEAE3AA31` |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\STAGE_A_DEVICE_EVIDENCE.mjs` | `52D95F805D52413862884697BE1CBBDDF275FC357BA16949C2E8CB907828DBED` |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\STAGE_A_WINDOWS_WATCHDOG.mjs` | `E91B77470E3C041D7F5504B48AB045C6A84363FCEFF5B348D4BB0A70ACB7ACD3` |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\STAGE_A_FIXTURE_INTEGRATION.mjs` | `5A4AD656BCB7B6248E958E926852EC565082BE80D5973DB0EAE34155062EDB07` |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\tests\stageADeviceEvidence.test.mjs` | `7F3661D0D9F46E2A553891EB5694EBC5759AFFD9D2034563C7D6B44F719A8079` |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\tests\stageAReadOnlyTransport.test.mjs` | `B574A041F2E0C295C496E01DB4A6DBA0605C9792A33126282272C7D1029CD046` |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\tests\stageAParsedIntegration.test.mjs` | `FC2EF194056CA8DC67C9277000CA75B4A5B867F299F9E7C54B247C871260496B` |

The existing reconstructed verifier remains `0744E2A124C038E3F598135DB2827A6E8B5445C958F82F25236604499E1A482E`. This report's SHA-256 is supplied in the external `STAGE_A_TRANSPORT_AND_PARSER_READINESS_REPORT.sha256.txt` file after report creation.

## Transport And Evidence

- The real adapter is disabled by default. Activation requires an explicit read-only live approval with authorizer, reference, serial, model, fingerprint, permitted query names, executable SHA-256, and a time-zone-aware approval period no longer than five minutes. The approved query set is snapshotted and frozen. There is no mock-to-real fallback.
- Device selection requires exactly one authorized device; the matching serial, model, and fingerprint are checked before other device queries. Commands use fixed argument arrays with `execFile` and `shell: false`. Android's remote shell still interprets its own command text, so all dynamic serials, APK paths, and PIDs are strictly constrained and no arbitrary remote command is accepted.
- The adapter rechecks the approved canonical executable path and SHA-256, uses a monotonic remaining deadline and bounded per-command timeouts, rejects concurrent queries, closes after failure, rejects unexpected stderr, and bounds output. A timeout may terminate only the child command started by the adapter; it does not signal an existing watchdog or device process. No retries are automatic.
- Parsers cover device state, package paths and UIDs, installed APK hash output, process listings and PID/UID/boot/start-time/command-line attribution, radio/default-route/network/tether/bridge evidence, and hash-bound watchdog heartbeat, deadline, process-observation and cleanup records. Historical cleanup is distinct from current termination: a historical completion record alone leaves termination INCONCLUSIVE. Malformed, duplicate, contradictory, stale, oversized or incomplete data fails closed.
- The Windows observer is separately disabled by default and binds a single approved PID to OS process creation time, executable hash and command-line hash, with observations bracketing the approved evidence files. It is not an attestation of the running image or its owner SID. No actual observer process query was performed during this work.
- The fixture integration parses synthetic command output and feeds the reconstructed verifier. A separate live entry point requires branded live transport and inspector objects, but its parser-profile gate currently returns INCONCLUSIVE before any device query. Per-run report output is restricted to sanitized classifications and metadata; report and SHA-256 sidecar are individually exclusive/atomic, not an atomic pair. A missing sidecar or persistence failure is INCONCLUSIVE. Checksums provide integrity, not authenticity.
- Raw command output is bounded and used in memory for parsing; the public transport query interface still returns raw output to its caller. The sanitized report does not include that output. This is a remaining privacy constraint, not a claim that arbitrary callers cannot retain raw data.

## Validation

- Focused Stage A mock, parser, transport and integration tests: **33 passed, 0 failed** per run, repeated **three times**. An inert synthetic file named like the adapter was hashed for activation tests but was never executed. A synthetic live-profile test verified the gate returns INCONCLUSIVE before any command.
- Final expanded applicable offline regression suite: **214 reported, 209 passed, 5 skipped, 0 failed**. Five additional test cases were filtered out and therefore are not included in 214.
- `npm run lint` passed; the configured lint command is `tsc --noEmit`. No separate lint implementation is configured. VS Code diagnostics reported no errors in the new files.
- Both database-enabling flags were explicitly `0`. No database, Firebase, or payment endpoint was contacted. No actual ADB command, including enumeration, was run.

### Previously Excluded Cases

Of the earlier 28 exclusions, 23 were run under the current restriction that pre-existing device and watchdog processes must not be terminated:

- The `empty PID-filtered logs` and `production supervisor rejects unapproved devices and fixture watchdog mode` tests were run. The first uses no logcat child; the second was inspected to confirm rejection occurs before the device runner is reached.
- Three `real child-process exit` candidate-persistence tests were run with newly created, harmless local test children. They do not operate on a device or existing watchdog.
- All 16 Windows restricted-rehearsal cases were run. They check local parsing, identity and rejection paths, use local fixtures or locally spawned test commands, and do not access a device or live service.
- `live flow remains fail-closed before transport` and `live lookup failure cannot start a mocked Firebase operation` were run; the launcher rejects Live mode before transport or credential access.

Five remain excluded:

1. `independent watchdog force-stops only the synthetic package at a short mocked deadline`: the test creates a mock watchdog and may kill that child in cleanup. Its command runner is mocked, but it was retained as an exclusion under the watchdog-process restriction. An in-process/mock-only rewrite could test part of its logic without terminating a watchdog.
2. `supervisor finish persists a verified per-run cleanup completion record`: likewise creates a mock watchdog and may kill it; an injected in-process finish fixture could cover part of the behavior.
3. `cleanup failure remains retry-only and never permits new UI actions`: likewise starts and may kill a mock watchdog; a state-machine fixture could cover the decisions without that child.
4. `unauthorized package identifier stops watchdog startup`: likewise creates and may kill a mock watchdog; an isolated validation fixture could cover startup rejection without spawning one.
5. `synthetic pipe delivers to the same-identity Node verifier`: its synthetic harness starts a PowerShell job and may stop it in cleanup; it was conservatively excluded because the harness contains process-control and credential-launcher code. A fully injected in-process pipe/provider fixture could be evaluated separately.

The five reported skips are the isolated Firebase authentication/migration test and four rehearsal PostgreSQL authentication/identity tests. They require database-backed environments prohibited by this task.

### Count Reconciliation

- Historical baseline: **181 passed, 5 skipped**, as recorded in the prior remediation report. The original per-test execution log is not available here, so the exact historical discovery set cannot be independently reconstructed.
- Previous reconstruction: **165 passed, 5 skipped**, with 28 exclusions and 12 new reconstruction tests. The arithmetic `181 - 28 + 12 = 165` is consistent with the recorded totals, but is not proof of each historical test's identity.
- This run: **165 + 23 re-enabled + 21 new = 209 passed**, with the same 5 database-gated skips and 5 retained exclusions. The 21 new cases are 8 evidence-parser, 9 transport, and 4 parsed-integration tests. No removals were made.

## APK And Safety

- APK: `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\android-offline\app\build\outputs\apk\debug\app-debug.apk`.
- Size: `19,752,062` bytes; SHA-256 `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`. Both match the expected existing artifact. It was not rebuilt, installed, or launched.
- No device interaction, application action, connectivity/permission change, termination of an existing device or watchdog process, live Firebase/PostgreSQL/payment access, or destructive Git action was performed. The phone's actual state was not observed, so this report cannot assert whether external state changed independently.

## Remaining Blockers

1. Complete, provenance-preserving target-Android connectivity/tethering/process output is not available locally to validate parser section boundaries, completeness or platform variants. Synthetic fixtures cannot establish that real output is complete. The live parser-profile gate remains closed; live completeness is **not confirmed**.
2. The historical watchdog heartbeat lacks a trusted current process-generation identity and cleanup proof. The new Windows observer's real CIM path and evidence-directory trust have not been exercised against a real watchdog. Historical PID values remain reference-only.
3. Hashing an executable immediately before spawning it does not eliminate a check-to-execution replacement race. Likewise, hashing the executable file currently named by a process does not prove which image was loaded at process creation. Evidence directory ACL/provenance and independent process ownership need further review.
4. The real adapter's subprocess and Android remote-shell behavior, output limits, parser compatibility, timeout cancellation, and report persistence have only fixture-level validation. The report/sidecar publication is not an atomic pair. Do not treat a report without its matching checksum as complete.

## Proposed Operator Instructions

1. Keep the phone untouched and do not run the real adapter. Supply complete, already-captured, sanitized target-Android output and authenticated watchdog evidence if available; do not generate new device evidence under this task.
2. Request an offline follow-up to validate parser completeness, output privacy, executable/process identity and evidence provenance using those captures and harmless local fixtures. Independently review the transport, timeout and report-consumption rules. Do not remove the live parser-profile gate until those concerns are resolved in an approved code change.
3. Only after a new readiness review returns GO, issue a separate, explicit, read-only authorization identifying the authorizer, unique reference, exact serial/model/build, approved original and synthetic packages and APK hash, approved executable paths and hashes, exact query allowlist, watchdog identity/evidence scope, and UTC start and expiry no more than five minutes apart.
4. Separately approve the precise executable retest procedure after the live gate is reviewed. Stop on any mismatch, timeout, ambiguity, incomplete evidence, or failed isolation. No install, launch, force-stop, uninstall, data clearing, radio/permission change, process termination, or live service access is included. This report is not authorization and supplies no executable device commands.