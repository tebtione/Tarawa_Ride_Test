# Stage A Standard ADB Transport Correction Report

## Decision

**NO-GO for requesting or running a compatibility probe.** This task made limited, fail-closed source corrections, but did not implement a usable standard-ADB transport. The server-selection and version-mismatch requirements cannot yet be guaranteed with the reviewed client path, and stable owned-client termination and bounded streaming are not implemented. The live factory now rejects activation rather than exposing the previous unsafe client path.

This is not a claim that safe isolation is impossible in principle. A free-port check, approved endpoint string, or executable hash alone cannot prevent an ADB client from contacting a different server or killing/restarting an existing server after a version mismatch. No custom ADB protocol implementation was introduced.

## Source Corrections

- Removed the transport module's `execFile` subprocess executor and its `node:child_process` import. The live factory now rejects even otherwise-valid activation before executable file access, server connection, or subprocess creation. The existing live-transport identity set is never populated by this module. This is a protective gate, not a functioning server-isolation mechanism.
- Reject non-integer, nonpositive, or greater-than-5,000-ms command timeouts before invoking a fixture executor. The pre-existing session constructor limits the overall monotonic window to five minutes and to the fresh approval's remaining duration.
- Apply the per-command monotonic deadline across identity validation and fixture execution. A response at or after the deadline is rejected even if the overall window remains; timeout or invalid evidence closes the transport to further queries. The timeout does not assert that a remote operation stopped.
- Retained existing serial, model, fingerprint, SDK, boot-ID, command allowlist, output parsing, and evidence controls. Tests use an injected fixture executor only; they do not activate ADB.

## Modified Files And Backups

| Absolute path | Final SHA-256 |
| --- | --- |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\STAGE_A_READ_ONLY_TRANSPORT.mjs` | `A3165C4873A34E0B490C1DA59A383EDC70D71EBB13A628E4E77F83CFC0ABC872` |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\tests\stageAReadOnlyTransport.test.mjs` | `993C57CC6E7F836DC89884FFD4D4194FC715B36DA170556B62CC0F96400D4601` |

The originals were copied before modification to `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\protected-backups\2026-12-27-standard-adb-correction`; both backup hashes matched the original sources and the backups were marked read-only. The backup directory ACL lists `SALUT\tebak`, SYSTEM, and Administrators. These controls do not protect against modification by the owner or administrators. The reference report matched SHA-256 `A00F9B830EB349E6EBB4132371EBD6F7A1DC1B83200FE042CD0AA0874D318B86`.

This report's SHA-256 is recorded in the external `STAGE_A_STANDARD_ADB_TRANSPORT_CORRECTION_REPORT.sha256.txt` file after report creation.

## Isolation, Ownership, And Overflow

The standard ADB client may start a missing local server and may kill/restart a mismatched server, as documented in the previous safety report. The live factory's unconditional rejection means this transport module cannot start an ADB client, select the default server, or restart a server through that factory. This is a denial-of-activation guarantee only; it is not evidence that an approved server endpoint can be isolated or authenticated.

No live probe client is spawned by the corrected module, so it does not terminate a client, existing process, process tree, or server. A stable Windows process-handle owner and a future deadline-only termination path are **not implemented**. libuv's upstream Windows implementation uses a process handle, but the installed runtime and all edge cases were not independently attested; Node's public documentation also warns about PID-reuse consequences. Neither that source inspection nor mock tests establish a production ownership guarantee.

The previous `execFile` path, including its automatic `maxBuffer` termination behavior, was removed. Oversized fixture responses are rejected and subsequent queries are blocked. A real bounded-streaming collector that can discard excess output without terminating the client before its approved deadline is **not implemented**. A fixture result is supplied in memory, so it does not prove bounded allocation for a live untrusted stream.

Server absence/refusal, selection races, version mismatch, server replacement, and actual process ownership are therefore not exercised against a real or isolated mock ADB server. Tests show only that supplying unverified server metadata cannot bypass the closed live gate. No claim is made that a client timeout or socket closure would stop remote execution.

## Validation

- Focused mock-only transport suite: **17 passed, 0 failed** per run, repeated **three times**. Coverage includes argument boundaries, unauthorized operations, multiple or wrong devices, malformed/oversized fixture responses, invalid timeouts including values over five seconds, overall expiry, a late monotonic response, timeout followed by a late response, and closed live activation. Server metadata variants cannot bypass the gate.
- Applicable offline regression suite, run serially: **225 reported, 220 passed, 5 skipped, 0 failed**. Five additional safety exclusions were filtered out of the reported total. `RUN_ISOLATED_AUTH_TESTS` and `RUN_REHEARSAL_AUTH_TESTS` were `0`.
- The five skipped cases require isolated PostgreSQL/authentication environments: one authentication/migration case and four rehearsal identity cases. The five retained exclusions are the four legacy tests that may terminate mock watchdog children and the synthetic pipe-job harness. They were not counted as passes.
- `npm run lint` passed (`tsc --noEmit`); no separate lint implementation is configured. VS Code diagnostics reported no errors in the two modified files.
- No actual ADB command, server startup or connection, device interaction, termination of an existing process or server, application action, connectivity/permission change, or live Firebase/PostgreSQL/payment access occurred.

## Observer Test Instability

The prior intermittent cases remain `observer independently rejects a process owned by the wrong account` and `observer rejects an old start boundary, a stale PID and a missing process`. Their original failure messages were not retained. The test helper's 20-second subprocess timeout, CIM/resource contention, and the 100-millisecond boundary are plausible contributors but unconfirmed. Both cases passed in the present serial regression run; that does not establish a root cause or remove the reliability risk. The legacy observer is not part of the minimal compatibility probe, but its reliability remains relevant to full watchdog verification.

## APK Preservation

Existing APK: `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\android-offline\app\build\outputs\apk\debug\app-debug.apk`; size `19,752,062` bytes; SHA-256 `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`. The package `com.tarawaride.app.offline` was established by the earlier local APK inspection and is bound to this unchanged hash. The APK was not rebuilt or deployed.

## Remaining Blockers And Practical Alternative

1. Establish an independently reviewed, race-resistant server-isolation mechanism for standard ADB that cannot contact or replace an unrelated existing server. A prechecked free port is insufficient, and no supported standard-client no-restart guarantee was established.
2. Implement and validate a Windows owned-client mechanism with stable process identity, deadline-only termination, bounded streaming, and tests for PID reuse, overflow, late responses, and termination failures. Do not equate termination with proof that the remote operation stopped.
3. Validate real Android output completeness and the previously identified executable, watchdog, and evidence provenance limitations. Keep the full Stage A live parser gate closed until separately reviewed.

The smallest practical operational alternative is a separately approved dedicated machine or isolated environment with no pre-existing ADB server, watchdog, or unrelated devices, plus an explicitly reviewed server-lifecycle policy and a separately authorized device attachment. That reduces the impact of a standard client's server replacement behavior but does not itself prove the required no-restart or process-ownership guarantees. If the operator instead chooses to permit server restart/termination, that is a separate change to the stated restrictions and requires explicit authorization. Neither alternative is authorized or executed here. No runnable probe wrapper is supplied while the decision is NO-GO.