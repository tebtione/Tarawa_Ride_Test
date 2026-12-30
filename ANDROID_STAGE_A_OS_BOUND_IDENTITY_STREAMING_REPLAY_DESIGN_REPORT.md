# Stage A OS-Bound Identity, Streaming, and Replay Design

## Decision And Scope

**OFFLINE DESIGN ONLY.** Phase 1 baseline checks passed. This document proposes no live implementation or activation, and no proposed control is treated as an operating-system guarantee until independently implemented, reviewed and tested. The live Stage A transport factory remains closed, the older compatibility wrapper remains unusable through it, and all seven readiness gates below remain **NO-GO**. Stage B1 remains **INCOMPLETE**; the original security canary was not accessed and its cleanup remains deferred. Its current physical state was not independently rechecked.

No production/runtime source was modified. No live transport, native feasibility or Stage B2 process, ADB command/server, device action, network access, APK operation, live service, database mutation, account/ACL change, protected evidence publication or application publication was performed. Two offline regression cases created and removed only their own temporary directories and inert files; those files were not executed.

## Phase 1 Baseline Integrity

The reference [Stage A-R1 report](ANDROID_STAGE_A_OFFLINE_SERVER_IDENTITY_TRANSPORT_REMEDIATION_REPORT.md) and its sidecar matched SHA-256 `0C5ABA47D5156562E6CE88FF1B05D3C33D7FAA32E641DF2290A88B6AEBF1017F`.

Before execution, the outstanding command was inspected: `Get-FileHash` reads the named local source file and the remaining statements print and compare its hash. It does not import, invoke or activate Stage A transport. The exact previously interrupted command was rerun:

```powershell
$hash=(Get-FileHash -LiteralPath 'STAGE_A_READ_ONLY_TRANSPORT.mjs' -Algorithm SHA256).Hash; Write-Output "LIVE_TRANSPORT_HASH=$hash"; Write-Output "UNCHANGED=$($hash -eq 'A3165C4873A34E0B490C1DA59A383EDC70D71EBB13A628E4E77F83CFC0ABC872')"
```

Sanitized output:

```text
LIVE_TRANSPORT_HASH=A3165C4873A34E0B490C1DA59A383EDC70D71EBB13A628E4E77F83CFC0ABC872
UNCHANGED=True
```

PowerShell reported successful completion. A further identical check wrapped in a script block emitted `POWERSHELL_SUCCESS_CODE=0` by mapping `$?` to zero; this is a PowerShell command-success status, not a separately launched process exit code. The comparison returned `True` on both runs. The unchanged [transport factory](STAGE_A_READ_ONLY_TRANSPORT.mjs#L140) ends with an unconditional server-isolation rejection after approval validation. [Fixture integration](STAGE_A_FIXTURE_INTEGRATION.mjs#L9) retains its false live-parser gate. The [synthetic identity fixture](STAGE_A_SERVER_IDENTITY_FIXTURE.mjs) returns only `INCONCLUSIVE`; the tests confirmed fixture objects cannot satisfy live transport identity or bypass the factory.

| Check | Result |
|---|---|
| `node --test tests/stageAReadOnlyTransport.test.mjs` | **50 passed, 0 failed, 0 cancelled, 0 skipped.** |
| Two previously excluded tests | Both passed in the 50. They create inert non-executable files in unique temporary directories, call the closed factory, and remove their own directories in `finally`; neither runs an ADB executable. They had been excluded from the prior in-memory-only selection. |
| `npm run lint` | **PASS**, `tsc --noEmit`, on the final source state. |
| B1 status | Formal deferral remains recorded in [Stage B1 report](ANDROID_STAGE_B1_FORMAL_CLEANUP_DEFERRAL_REPORT.md); no current canary inspection was made. |

## Threat Model And Trust Boundary

Assume the operating system kernel and the expressly approved security authority are trusted. Untrusted or lower-privileged local users/processes may create similarly named endpoints, race a server restart, supply forged metadata or output, reuse stale authorizations, interrupt execution, and send malformed or excessive messages. A same-privilege attacker able to duplicate handles, impersonate the trusted launcher or modify its executable, the approved store, its parents or the authorization channel is **not automatically excluded**; the authority must either expand controls and tests to cover that actor or document it as outside the boundary. Administrators/kernel compromise are outside this proposal unless a stronger separately approved threat model says otherwise.

The model must bind one fresh authorization, approved operation set, run and request IDs to a particular authenticated peer connection and a particular process generation. A path, PID, PID-owning port table, process name, console message, caller-supplied callback, synthetic fixture or hash of a different on-disk file is not independent peer identity. Any ambiguity yields `INCONCLUSIVE` or `FAIL`, not authorization.

## A. Proposed OS-Bound Server Identity

1. The authority approves the intended server architecture and executable provenance, version, account SID, token properties and protected parent paths. The client obtains fresh evidence from trusted Windows interfaces, not the server's self-report: retain process handles, compare handle-derived PID and creation time, query the process primary token's user SID and relevant restrictions/integrity, and validate the approved image/deployment under an explicit trusted-host model. Token SID alone does not establish all effective rights or a thread's impersonation state.
2. **Named pipe option:** for a purpose-built, separately approved local helper that actually exposes a named pipe, open the exact approved endpoint with restrictive security, reject remote endpoints and inspect the server PID associated with the connected pipe handle, such as via `GetNamedPipeServerProcessId`. Bind the retained process handle and creation time to that PID, check the connection and process again across the session, and fail closed on disconnect, ambiguity, restart or evidence mismatch. Server-side client-token impersonation and endpoint ACLs need their own review; a client-side server PID is not proof of the server thread's effective impersonation token.
3. There is no demonstrated atomic binding here between the returned pipe-server PID, an independently opened process handle and a single loaded image across PID reuse or server termination. Pre/post checks reduce but do not by themselves eliminate all races or same-privilege handle-sharing scenarios. Require an independently reviewed binding strategy and controlled replacement/race tests; if the residual race cannot meet the authority's threat model, stop. Do not equate server creation time, an image path/hash, or an endpoint name alone with identity.
4. Existing ADB commonly uses a local TCP smart socket; this review does **not** establish that the existing ADB server exposes an equivalent named pipe or that a pipe helper is a drop-in replacement. A TCP alternative requires separately reviewed OS connection-to-owning-process/generation binding, handling endpoint ownership races, server replacement and the standard client's startup/restart behavior. A helper or broker adds an additional trust boundary and cannot simply assert that it has authenticated the ADB server.
5. Bind the verified endpoint handle, process generation, fresh run/request IDs and approval to the entire transport session, not a reusable PID string. Recheck connection/process liveness and generation at defined transitions, prohibit concurrent substitution, and close only owned resources. Use a monotonic session deadline and fresh evidence; a restart, expired authorization, unexpected impersonation, missing identity or cancellation ends the session without a runtime PASS.

These are design requirements only. API presence, Windows ownership semantics and any named-pipe/TCP peer binding have not been tested or independently attested in this task.

## B. Proposed Bounded Streaming Transport

This is a candidate contract for a future purpose-built adapter, not a claim that existing ADB uses this framing or that the current transport enforces it.

- Negotiate exactly one explicitly approved protocol version and operation allowlist. Reject unsupported versions and operations before allocating or executing anything. Each request carries its authorization, session and unique request identity; response IDs and operation must match.
- Use a fixed-width bounded header with a validated unsigned length, a defined byte order and a bounded typed payload schema. Check the header, integer overflow and declared length before allocation or payload reading. Reject unknown fields/types, invalid text encoding, duplicate fields and unexpected extra messages. No raw device, credential or UI data enters logs by default.
- Set independently reviewed per-message, per-session cumulative byte, maximum message-count and concurrent-request limits, and a hard memory budget including header, decoder, queue and parser overhead. Stream into bounded buffers; stop reading on limit rather than buffering an unbounded payload. Backpressure must not create an unbounded upstream queue. Limits remain configuration-approved, not caller-overridable upward.
- Enforce monotonic connection, header, payload, operation and overall session deadlines. A delayed fragment does not reset the overall deadline indefinitely. On timeout, cancellation, malformed frame, unexpected EOF or peer identity change, close only the owned connection and mark the run `INCONCLUSIVE`/`FAIL`. Connection closure does not prove a remote operation stopped. Never kill or restart an unrelated server or process.
- Disallow partial success on truncation or a late response. Only complete, schema-validated responses bound to the approved peer and an independently verified completion chain can contribute to a later acceptance decision; no fixture response or successful read alone establishes device safety.

## C. Proposed Durable Replay Protection

The current [fixture ledger](STAGE_A_SERVER_IDENTITY_FIXTURE.mjs) is process-local and resets with a new harness; it is not durable or authenticated. A future design must use separately approved protected NTFS storage and an independent completion authority:

1. Bind immutable authorization ID, run ID, request ID, allowed operation, endpoint/process generation, expiry and relevant digest to each record. Concurrent claims for a key must use a reviewed atomic exclusive reservation with protected directory/object handles; duplicate or conflicting reservations fail closed. Define case normalization, maximum sizes and identifier uniqueness before implementation.
2. Use a monotonic state machine such as `RESERVED -> PENDING_COMPLETION -> ACCEPTED`, with explicit `FAILED`, `INTERRUPTED` and `INCONCLUSIVE` outcomes. `RESERVED`, a valid checksum, a rename or a journal entry alone never proves authorization, successful action or independently observed completion. `ACCEPTED` requires separately authenticated completion, identity, policy, evidence digest and cleanup under the applicable acceptance policy.
3. Review parent/volume and target handles, owner, DACL/effective access, inherited rights, reparse points, hard links and path replacement. Atomic file creation or rename alone does not establish protected access. A privileged or same-user adversary outside the approved ACL boundary remains a risk; no ACL modification is authorized here. Existing [ACL preflight](OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1) explicitly leaves `unprivilegedDenied=false`.
4. Define atomic reservation, concurrent commit serialization, flush ordering and restart recovery, including storage-full, write/flush failure, interrupted rename and uncertain completion. Use Windows/NTFS operations only after verifying their supported semantics on the target; a successful flush is not a universal proof against all storage or power failures. On recovery, never promote uncertain/incomplete work to success; leave it blocked pending independently verified resolution.
5. Define approved retention, expiry, custody and identity-bound cleanup of only owned objects. No automatic replay or deletion on ambiguous recovery. Exactly-once external side effects cannot be inferred from a local ledger; a retry would require its own approved idempotency and authorization policy. The original security canary and historical evidence are excluded.

## D. Feasibility And Implementation Plan

Windows 11 Home provides candidate native process, token, named-pipe and NTFS facilities, and the previous operator-reported checkpoint found seven exports for other isolation APIs. This review did not test named-pipe peer identification, token access, storage semantics, ADB compatibility or actual isolation. No paid component is inherently required by the proposed design, but **a compliant free solution is not yet demonstrated**. Possible approaches are a reviewed native helper using Windows APIs or an independently reviewed direct transport to an existing server; each must satisfy the same host, provenance, race and lifecycle requirements. Neither is authorized or recommended for immediate execution.

Proposed future work, requiring separate authorizations:

1. Security authority approves the threat model, endpoint choice, actual ADB compatibility, identity-binding design and a decision on unresolved PID/pipe/TCP races. Identify whether any native helper and process privileges are necessary.
2. Add **offline-only** state-machine and parser fixtures adjacent to [STAGE_A_READ_ONLY_TRANSPORT.mjs](STAGE_A_READ_ONLY_TRANSPORT.mjs), [STAGE_A_SERVER_IDENTITY_FIXTURE.mjs](STAGE_A_SERVER_IDENTITY_FIXTURE.mjs), [tests/stageAReadOnlyTransport.test.mjs](tests/stageAReadOnlyTransport.test.mjs) and relevant new tests as reviewed. Preserve the unconditional live factory rejection and `LIVE_PARSER_PROFILE_VALIDATED = false`; do not adapt the historical wrapper to bypass them.
3. Design protected durable claims and independent completion integration with [STAGE_A_WINDOWS_WATCHDOG.mjs](STAGE_A_WINDOWS_WATCHDOG.mjs), [WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1](WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1) and the currently disabled [visual publisher](scripts/physical-visual-evidence.mjs). These existing components are not interchangeable completion authorities. Do not enable publication as part of parser work.
4. Only after design and fixture acceptance, request a separate narrowly scoped disposable Windows-runtime validation for each proposed boundary and its cleanup. A later real server/device compatibility preflight requires another explicit time-bounded authorization, approved private evidence handling and a new gate review. No such work is authorized now.

## Offline Test Matrix

| Area | Future offline fixtures | Runtime gap |
|---|---|---|
| Identity and session binding | Wrong SID, token, image, process generation, endpoint, connection, restart, duplicate ID and stale evidence; fixture never creates runtime PASS. | Actual Windows handle/peer binding, impersonation and race behavior. |
| Frame parser | Unsupported version, illegal length/overflow, duplicate/unknown fields, malformed UTF-8, partial header/body and EOF. | Real protocol compatibility and bounded OS I/O. |
| Resource limits | Per-message, cumulative and queue overflow; max concurrency; backpressure and memory-accounting assertions. | Actual memory, scheduler and transport behavior under load. |
| Deadlines and interruption | Late fragments, timeout before/after reservation, cancellation, peer substitution and late responses; no false completion. | OS cancellation, owned-handle lifetime and remote operation state. |
| Replay and crash recovery | Concurrent duplicate reservations, conflict, failed flush, partial commit, restart and uncertain completion. | Actual NTFS atomicity, access control, flush and crash semantics. |
| Gate preservation | Synthetic evidence cannot satisfy live identity or protected publication; historical wrapper remains unable to activate transport. | Independent acceptance of any future change to the live gates. |

## Remaining Blockers And Recommendations

| Decision | Status / blocker |
|---|---|
| Request native feasibility-test authorization | **NO-GO:** isolation/observer design and disposable test prerequisites not accepted. |
| Stage B2 execution | **NO-GO:** real isolation, provenance, independent completion and observer-owned handle closure unverified. |
| Request device-preflight authorization | **NO-GO:** server identity binding, live bounded transport and private evidence protections unverified; live factory is closed. |
| Request physical lifecycle-test authorization | **NO-GO:** device preflight, watchdog, safe capture and independent audit evidence are not accepted. |
| Protected evidence publication | **NO-GO:** effective NTFS boundary, durable replay and independent completion remain unverified; publisher remains disabled. |
| Live Firebase integration | **NO-GO:** separately approved project/credentials, isolation and provider recovery are not established. |
| Application publication | **NO-GO:** physical, security, live integration and release requirements remain incomplete. |

**Minimum next authorization:** an offline-only implementation and regression phase for the approved identity/session, bounded-framing and durable-replay *models*, using synthetic data and mocked storage only, with live gates unchanged. First obtain security-authority review of this threat model and endpoint choice. Any real sockets, server, process, NTFS security validation or device activity needs separate later authorization.

The final report SHA-256 is recorded and verified in the adjacent [checksum sidecar](ANDROID_STAGE_A_OS_BOUND_IDENTITY_STREAMING_REPLAY_DESIGN_REPORT.md.sha256.txt); embedding its own digest in this report would change the bytes being hashed.