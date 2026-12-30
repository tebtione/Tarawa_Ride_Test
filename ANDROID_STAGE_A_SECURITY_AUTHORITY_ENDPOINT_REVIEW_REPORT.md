# Stage A Security Authority and Endpoint Review

## Decision

**Internal architecture review only; not independent security certification or authority approval.** The baseline [design report](ANDROID_STAGE_A_OS_BOUND_IDENTITY_STREAMING_REPLAY_DESIGN_REPORT.md) and its sidecar matched SHA-256 `223E2AC340530B66A928034C796C19CE729998EF2C1D87E3D96C6B9155B112DC`. The live transport source still matched the previously recorded closed-gate hash `A3165C4873A34E0B490C1DA59A383EDC70D71EBB13A628E4E77F83CFC0ABC872`. The live parser remains gated, the unsafe UI dump and protected visual publisher remain disabled, and the synthetic fixture produces only `INCONCLUSIVE` classifications. Historical results of 50 offline tests and TypeScript validation were not rerun here.

**Conditional GO to request authorization for offline-only synthetic models**, provided the security authority accepts the scope and threat-model questions below. This is permission to ask, not permission to implement. There is **no approved production endpoint**: a local named pipe to a purpose-built trusted helper is the preferred *candidate for future design evaluation*, not a verified ADB transport or accepted security boundary. All seven existing readiness decisions remain **NO-GO**. Stage B1 remains **INCOMPLETE**, with original canary cleanup formally deferred.

## Threat Model And Trust Boundaries

This review adopts the baseline's proposed trust model for analysis only; the responsible authority has not formally accepted its assumptions.

| Actor / boundary | Responsibility and risk |
|---|---|
| Security authority | Approves threat model, authorization, exact endpoint, executable/image provenance, permissible operations, observation independence and stop conditions. A report, fixture or developer cannot grant that approval. |
| Owner / trusted launcher and observer | Within a specifically approved run, protect approval and evidence handling, independently validate OS observations and own only approved handles/resources. Creator and observer must not collapse into an unverified self-report; their required independence is not yet resolved. |
| Administrator | May provision separately approved resources and is powerful enough to alter policies, objects, processes or evidence. A compromised administrator or kernel is **outside the proposed model**, not defeated by a user-mode ACL. Any policy/ACL change requires separate authorization. |
| Restricted account/process | Treated as potentially hostile to the boundary, even when running synthetic code. It must not be able to forge trusted approval, process identity, completion or a protected record. Current token and filesystem observations do not prove this property. |
| Other local or same-user processes | Can attempt endpoint substitution, replay, resource exhaustion or observation interference. Same-user handle duplication, writable executables, approval theft and thread impersonation may defeat isolation unless explicitly addressed; inclusion of same-privilege adversaries in the final threat model remains unresolved. |
| OS and storage | Windows kernel identity, object manager, access checks, process handles and approved NTFS behavior are trusted only within documented interfaces and independently verified configuration. Kernel compromise, malicious storage firmware and guarantees beyond tested durability are not covered. |

**Token and provenance gaps:** verify the expected server process token's user SID, groups, restrictions, integrity and relevant privileges through an independently trusted observer, plus creation time and retained process handle. A process primary token does not establish a server thread's effective impersonation token or every brokered access path. A restricted process's supplied SID, PID, text, callback or evidence file cannot be its own authority. PID and creation time reduce reuse ambiguity but do not alone atomically bind a transport endpoint and loaded image. An approved executable hash identifies inspected bytes, not necessarily the executing image after path replacement or DLL loading.

The named endpoint, connection handle, process generation, approval, run and request must be bound across operation and completion. Endpoint creation/connection, PID lookup/open, token query, image check, server exit and storage publication all contain possible time-of-check/time-of-use windows. Pre/post checks and restrictive ACLs reduce exposure but do not prove all races are closed. Fail closed if server generation, account, endpoint, connection, authority or observer differs or cannot be independently established. A server may exit after identification; a PID may be reused; same-privilege actors may share/duplicate handles. OS-level enforcement and review of these cases require separate native feasibility tests.

## Endpoint Comparison

The following documented Windows/Node/.NET facilities are candidate capabilities, not measurements performed in this review. Their exact API contracts, access requirements, availability on the target and race behavior need independent verification. `Bounded` below means an application can implement limits, not that the endpoint supplies the full protocol policy automatically.

| Option | Peer identity, access and substitution | Streaming, cancellation and interoperability | Windows 11 Home / cost / complexity |
|---|---|---|---|
| Local Windows named pipe to a purpose-built helper | Windows supports pipe ACLs and a connected-pipe server PID query. A restrictive DACL and first-instance creation policy can constrain access or fail on an occupied name, but neither proves loaded-image/process-generation identity or prevents same-privilege spoofing, handle sharing or PID races. Server-side client-token impersonation needs explicit control. A pipe to a helper does not identify a downstream ADB server. | Supports streamed bytes and application-level bounds/deadlines; close/cancel does not prove a remote operation stopped. Node's Windows named-pipe transport and PowerShell/.NET pipe classes are possible clients; native peer/token inspection may require a separately reviewed native bridge. | Candidate OS facility on Home; no paid library inherently required. Medium-high helper and native identity complexity; not yet tested. |
| Loopback TCP to an existing ADB server | No per-connection user DACL comparable to a protected pipe is established by binding loopback. Windows endpoint/PID tables provide useful ownership observations but are not an atomic authenticated binding of an established peer to a process generation or loaded image. Port/PID prechecks are insufficient. Standard client startup/version replacement remains a risk. | Byte-stream limits and timeouts are implementable; a closed socket does not guarantee remote cancellation. Node and PowerShell/.NET can use TCP, but a custom direct client must implement and validate the actual ADB protocol without silently changing server lifecycle. | Free native/standard tooling; direct ADB compatibility plausible but unverified. High identity/race and protocol-review complexity. |
| Windows local RPC (for example a local RPC transport) | Windows RPC can provide configured authentication, authorization and impersonation facilities, subject to security configuration and API semantics. This is not automatically independent process-image or PID-generation attestation; endpoint selection, impersonation level and callback policy must be reviewed. | RPC provides structured calls, but application-level size, cumulative memory, deadlines and ambiguous cancellation still need enforcement. Node/PowerShell interoperability likely needs a native helper or binding whose availability is unverified. | Native Windows candidate on Home, no paid component assumed; high integration, interface-generation and provenance complexity. |

**Recommendation:** carry the named-pipe helper as the first offline design candidate for a controlled local trust boundary because per-endpoint access control and connected-peer PID observations are available as platform building blocks. **Do not select it for production or claim it meets requirements yet.** The helper's own creation, pipe identity, server token, same-user attacker model, loaded-image binding and any downstream ADB connection must each be independently solved. If its residual races or added downstream boundary cannot satisfy the approved threat model, reject it and evaluate a reviewed alternative. The current standard ADB client cannot be assumed to speak this pipe protocol; loopback TCP remains the relevant existing ADB boundary. Local RPC remains a possible alternative, not a bypass of process provenance.

## Bounded Streaming Review

The baseline correctly requires a versioned frame, strict schema, monotonic deadlines, per-message and cumulative limits, and fail-closed completion. It does **not** establish approved numerical limits or an actual transport implementation. Values must be set by the future authority and checked before allocation; the existing fixture's 65,536-byte cap is a fixture limit, not a proven live-memory bound.

- Account for header bytes, decoded payload, queued messages, parser copies, concurrent requests, retained evidence and backpressure, not just declared payload length. Enforce per-frame, cumulative session, count, concurrency and total-memory limits, with integer overflow checks before allocation.
- Reject unsupported protocol version, invalid framing/length, malformed UTF-8, duplicate or unknown fields, wrong request/session/operation, partial headers and bodies, unexpected EOF and trailing bytes/messages. Clarify whether trailing bytes are a valid next frame or a violation; never accept an incomplete frame as success.
- Use separate connection, header/read, operation and absolute monotonic session deadlines. A slow peer cannot renew the overall deadline indefinitely. On cancellation, timeout, interruption, disconnect or peer change, close only owned resources and record `INCONCLUSIVE` or `FAIL`; remote execution may continue and requires independently reviewed handling.
- Premature success risks include acknowledging a complete header before payload validation, checking size only after accumulating bytes, accepting a stale/duplicate request, treating a timed-out partial response as complete, promoting a late response after cancellation, or trusting peer-reported completion. None may produce runtime PASS.

## Durable Replay Review

Bind authorization ID, unique run/session/request IDs, approved operation, endpoint connection and process generation, deadline and evidence digest to a single immutable claim. `RESERVED`, `PENDING_COMPLETION`, `FAILED`, `INTERRUPTED` and `INCONCLUSIVE` are never successful authorization or physical-test acceptance. Only an independently authenticated completion, identity, security policy, output and cleanup review could later permit an accepted result; no fixture produces runtime PASS.

Atomic reservation and duplicate rejection must be tested under concurrent contenders; a single in-memory map or a process-local lock is not durable or cross-process protection. A crash or restart before independent completion remains **INCONCLUSIVE** even if a file, checksum or rename exists. Replay after interrupted work must not auto-execute: require a separately approved resolution/idempotency policy. A local journal cannot itself prove exactly-once external side effects.

Protected storage requires authority-approved owner, DACL/effective access, parent directory and volume trust, reparse-point and path-substitution defenses, hard-link policy, handle-bound object identity, atomic creation/commit, serialization, flush/error handling and independently reviewed crash recovery. NTFS semantics and hardware/OS durability are target-dependent; a successful flush is not universal power-loss proof. Same-user and administrator trust assumptions must be explicit. Retention and deletion apply only to uniquely identified run-owned resources under a separately approved policy; ambiguous objects, historical evidence and the retained canary are never auto-cleaned. The existing ACL preflight reports `unprivilegedDenied=false` and is not sufficient proof.

## Proposed Offline-Only Implementation

**Proposal only; no source edits or tests are authorized by this review.** Candidate files, subject to explicit later approval:

| Candidate | Proposed scope |
|---|---|
| New `STAGE_A_OFFLINE_SECURITY_MODEL.mjs` | Pure synthetic session/identity comparison, incremental frame parser and mock replay state machine; no networking, native calls, files, subprocesses or production hooks. |
| New `tests/stageAOfflineSecurityModel.test.mjs` | In-memory deterministic fixtures and simulated storage/concurrency/crash behavior. |
| Existing [STAGE_A_SERVER_IDENTITY_FIXTURE.mjs](STAGE_A_SERVER_IDENTITY_FIXTURE.mjs) and [tests/stageAReadOnlyTransport.test.mjs](tests/stageAReadOnlyTransport.test.mjs) | Reuse existing fixture conventions and add narrowly scoped regression cases only if necessary; preserve runtime `INCONCLUSIVE`. |
| Existing [STAGE_A_READ_ONLY_TRANSPORT.mjs](STAGE_A_READ_ONLY_TRANSPORT.mjs), [STAGE_A_FIXTURE_INTEGRATION.mjs](STAGE_A_FIXTURE_INTEGRATION.mjs), and [scripts/physical-visual-evidence.mjs](scripts/physical-visual-evidence.mjs) | Read-only gate assertions only; no live activation, live parser or publication changes. |

Synthetic interfaces should accept exact-schema, immutable fixture inputs: approved fixture session/operation IDs and modeled process/connection identities; bounded byte chunks and simulated monotonic timestamps; and a mocked claim store exposing deterministic reserve, transition, interruption and restart events. They must not accept a real transport, native handle, caller-supplied runtime-success callback or production authorization. Results must always include `classification: INCONCLUSIVE` and a synthetic-only marker, including consistent cases; mock labels cannot constitute independent evidence.

| Test group | Positive and negative cases / future acceptance |
|---|---|
| Identity/session | Consistent synthetic binding; wrong SID, image, process generation, endpoint, run or connection; stale approval; self-report; endpoint switch; timeout; forged runtime marker. |
| Streaming | Valid fragmented frames; bad version, oversized header/length, integer overflow, malformed encoding, duplicate fields, partial message, EOF, trailing data, slow fragments, cancellation and late delivery. Verify message, cumulative, queue and memory-model bounds. |
| Replay/concurrency | Unique reservation; duplicate run/request; concurrent contenders under deterministic interleavings; unauthorized transition; interruption at every transition; mock restart and persistence; storage-full/write/flush/commit failures and uncertain completion. Only one mock reservation wins; no interrupted or ambiguous case becomes success. |
| Gate regression | Existing closed live factory, false live parser and disabled publication remain unchanged; synthetic fixtures cannot activate a live transport or yield runtime PASS. Include the relevant existing offline tests, `npm run lint`, and narrow model tests; exclude any test that performs actual ADB, server, socket, device or native feasibility actions. |

Acceptance for the future offline phase requires the authority's prior approval of scope, deterministic tests with no real sockets/native/process/device/storage security actions, explicit test counts and failures, unchanged gate hashes, and no path from synthetic data to runtime authorization or PASS. Synthetic consistency is not actual OS enforcement or durable replay protection.

**Rollback:** record hashes and a non-destructive backup before any separately authorized modification; if the offline phase fails, stop and preserve failure evidence and user changes. Remove or restore only artifacts created by that phase after checking their identities and obtaining any required authorization; never overwrite existing changes, touch the canary, or weaken a gate. No rollback operation is authorized now.

**Later native feasibility tests:** separately authorize disposable tests for pipe creation and peer PID/token binding, server termination/replacement and PID reuse, impersonation, same-user handle sharing, stream overflow/EOF/cancel, and approved temporary NTFS ACL/reparse/atomic reservation/crash behavior. A downstream ADB server requires its own separate, explicitly authorized endpoint and no-restart analysis. No native test is authorized by this report.

## Remaining Blockers And Recommendations

| Decision | Status |
|---|---|
| Request offline-only synthetic model implementation | **Conditional GO to request authorization**, after authority review of the scope and unresolved trust assumptions. No implementation authorized here. |
| Request native feasibility-test authorization | **NO-GO:** peer/process binding, impersonation model and disposable test design not accepted. |
| Stage B2 execution | **NO-GO:** actual isolation, provenance, independent completion and observer-owned handle closure unverified. |
| Request device-preflight authorization | **NO-GO:** authenticated server boundary, bounded live transport and private evidence handling unverified; factory closed. |
| Request physical lifecycle-test authorization | **NO-GO:** device preflight, watchdog, safe capture and independently authenticated audit evidence incomplete. |
| Protected evidence publication | **NO-GO:** effective NTFS boundary, durable replay and independent completion unverified; publisher disabled. |
| Live Firebase integration | **NO-GO:** separate project isolation, credential custody and provider/deployment review required. |
| Application publication | **NO-GO:** physical, security, live integration and release requirements incomplete. |

**Minimum next authorization:** after security-authority review, an offline-only synthetic parser/session/replay model and focused mocked regression tests in the candidate files above, explicitly preserving every live gate. Any real endpoint, socket, native helper, process, NTFS security validation or device action requires separate later authorization.

This report's SHA-256 is recorded and verified in the adjacent [checksum sidecar](ANDROID_STAGE_A_SECURITY_AUTHORITY_ENDPOINT_REVIEW_REPORT.md.sha256.txt); the digest cannot be embedded in the bytes it hashes without changing them. No source implementation, runtime test, external network call, ADB/device action, policy/ACL change, protected publication or canary access occurred in this review. The canary's current physical state was not rechecked.