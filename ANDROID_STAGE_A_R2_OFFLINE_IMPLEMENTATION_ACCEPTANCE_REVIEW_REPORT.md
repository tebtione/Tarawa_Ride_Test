# Stage A-R2 Offline Implementation Acceptance Review

## Decision And Findings

**OFFLINE SYNTHETIC IMPLEMENTATION ACCEPTANCE: NO-GO. ADDITIONAL OFFLINE REMEDIATION: REQUIRED. REQUEST NATIVE FEASIBILITY-TEST AUTHORIZATION: NO-GO.** Existing tests pass and the live gates remain closed, but the reviewed fixture has the design/coverage defects below. These are synthetic-model defects, not an observed live exploit or proof that runtime PASS is possible. No source or test was modified in this review.

1. **Deadline policy is not bounded by an approved maximum, and equality is accepted.** [parseStream](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L117) accepts any positive safe-integer connection, read and overall duration supplied by the scenario, and uses `>` rather than `>=` when checking elapsed deadlines. Thus a caller can select an extremely long modeled duration and an event exactly at a deadline is not rejected on that comparison. The existing transport's reviewed monotonic check rejects at or after its command deadline. The tests cover exceeding deadlines, not equality or oversized configured durations. **Remediation:** separately approve explicit synthetic policy maxima and deadline semantics; add boundary, overflow and tampered-policy cases. No runtime PASS follows from either behavior.
2. **The R2 fixture does not model an explicit scoped authorization or wire-bound request.** [claim](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L21) contains only a synthetic kind and run/session/request IDs; it has no approval identity, operation allowlist, issuance/expiry or approved bounds. [parseStream](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L117) accepts a fixed `VISIBILITY_OK` payload without a request, run, session or operation field. Outer fixture comparisons are useful, but they do not model approved operation binding or a mismatched response on the wire. This limitation was disclosed in the implementation report and does not bypass the closed live factory. **Remediation:** separately authorize an exact-schema synthetic approval and bounded wire/session/request/operation binding, with stale/replayed approval and mismatched-response tests.
3. **Rejected-record retention can be calculated from reservation rather than failure.** [evaluateSyntheticSecurityModel](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L157) records `reservedAt` at stream start and uses it when transitioning a later parse/evidence failure to `REJECTED`; [cleanup](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L69) measures retention from that value. A failure at a later simulated time can therefore reach the modeled cleanup threshold too early relative to the failure. It retains a replay tombstone, and this is not real NTFS deletion. **Remediation:** separately authorize modeling a trustworthy failure-transition time or conservatively block cleanup when it is unknown; add late-failure and retention-boundary tests.
4. **Exact object shape is not complete primitive-type validation.** [claim and record](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L21) pass IDs directly to regex `.test`, which can coerce non-string values; [server/observer](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L89) similarly use regexes for some untyped fields. Matching objects may invoke caller-provided coercion rather than represent inert identifiers. Existing tests use ordinary primitive fixtures and do not test accessor/proxy/coercion behavior. **Remediation:** require primitive strings before matching, constrain fixture inputs and add non-string/coercion negative cases. JavaScript proxy traps cannot be made into trusted independent evidence merely by shape checks.

The requested review remains non-authorizing: the only model results are `INCONCLUSIVE` with `liveAuthorization: false`; constructor errors also do not grant authorization. There is no live transport, named-pipe or production launcher integration in the candidate. A caller could forge consistent **synthetic** expected and observed data or a well-formed mock replay snapshot; this limitation is documented and does not constitute verified observer independence or a live authorization path.

## Integrity And Baseline

All three supplied reports and each sidecar's contents matched their expected SHA-256 values before review. The implementation report sidecar itself also matched `98DF3FD3CC21E6F61950B50A7D8ADB5C809F51C0A6B2069527CDA3F6E30BE634`.

| Reference / source | Verified SHA-256 |
|---|---|
| [Implementation report](ANDROID_STAGE_A_R2_OFFLINE_SYNTHETIC_SECURITY_MODEL_IMPLEMENTATION_REPORT.md) | `5BC252801D02928264FC3729725201B377349917AC77AD0B4D965B0056D25ABB` |
| [Security architecture review](ANDROID_STAGE_A_SECURITY_AUTHORITY_ENDPOINT_REVIEW_REPORT.md) | `CB1100C9DC3E83A69346D4C437739D4AAAEAEEC8B410873FA5FC3B02BB4B36F5` |
| [Previous design](ANDROID_STAGE_A_OS_BOUND_IDENTITY_STREAMING_REPLAY_DESIGN_REPORT.md) | `223E2AC340530B66A928034C796C19CE729998EF2C1D87E3D96C6B9155B112DC` |
| [Synthetic model](STAGE_A_OFFLINE_SECURITY_MODEL.mjs) | `06F58EB55535D9D94752366892A5BE3F6994B15EFB2973BBFC38826452B08FE7` |
| [Synthetic model tests](tests/stageAOfflineSecurityModel.test.mjs) | `4111FD51F1A842DE4C8E40022DD3234B07E3F888383F8BDC5AA41203A41FC16F` |

Both model and test were newly created in R2; the implementation report explicitly records that there were no pre-existing originals and therefore no original-source backups for these two files. No such backup is claimed to exist or be verified. The recorded live transport, parser, disabled publisher, supervisor, `server.ts` and `package.json` hashes all matched before and after the regression. The live transport factory still unconditionally rejects activation; the live parser flag remains false; the publisher and unsafe UI-dump path remain disabled. The new model is imported only by its test module in the reviewed source search.

The project owner's accepted threat model keeps restricted-account and same-privilege attackers in scope; same SID is not trust. Independent observer identity, separation, protected evidence, process lifecycle and run/session binding are mandatory for future runtime acceptance. A compromised administrator, SYSTEM, kernel or trusted observer is outside that proposed boundary. None of those OS guarantees is established by this review. Stage B1 remains **INCOMPLETE**, original-canary cleanup is deferred, and the canary was not accessed; its current physical state is not independently verified.

## Identity And Observer Review

The fixture compares expected synthetic server account/SID, PID, creation time, image label, endpoint owner, generation and connection with opening and closing observations. Tests cover wrong SID/account/process, PID reuse, same-account endpoint substitution, self-report, session/connection changes, observer impersonation, missing evidence and inconsistent expected/observed observer identity. Token restriction, integrity and impersonation are supplied fixture attributes. The expected observer has a different SID and modeled separation, access denial, lifecycle independence and protected-evidence flags; completion is bound to the fixture run/session/request/observer with exit code zero.

These are comparisons of caller-supplied values, not independently obtained Windows process, token, endpoint or observer evidence. A caller able to forge all expected and observed claims can produce a synthetic `CONSISTENT` outcome, but not live authorization or runtime PASS. Actual token and thread impersonation state, image provenance, endpoint-to-process generation, same-privilege interference resistance, OS privilege separation, protected independent evidence, process-handle wait/exit and handle closure all require separately authorized native design and verification. A separate process under the same account alone is not independence.

## Streaming And Replay Review

The fixture checks one-byte version, a four-byte big-endian length and one fixed payload; it handles fragmented data, rejects malformed or oversized headers, unexpected EOF, trailing data and nonmatching payload, and models cancellation/interruption. Internal parser allocation is bounded to at most 261 bytes before copying input; frame payload is capped at 256 bytes, session input at 512 bytes and event count at 32. Existing caller-owned byte arrays, string fields, JS heap and any future real stream/queue are not bounded by this internal allocation. No actual transport, stream backpressure, OS clock or ADB framing is tested. The deadline and wire-binding issues above prevent full offline acceptance.

The synthetic store synchronously reserves IDs within one in-memory instance, rejects duplicates, binds run/session pairs, and models pending, committed, rejected, interrupted and cleaned/tombstone states. A copied synthetic snapshot simulates restart; pending becomes interrupted. Tests cover deterministic single-process contenders, incomplete reservations, duplicate requests, corrupt schemas, simulated crash/failure and retention. This does **not** establish cross-process atomicity, authenticated state, actual durable NTFS persistence, ACL protection, reparse safety or crash/flush semantics. A fabricated but schema-valid committed record cannot be distinguished from an authentic durable record. Required native assumptions include verified identity-bound storage and parents, effective DACLs, handle-bound object identity, serialization, atomic reservation, flush/recovery semantics, safe retention and independently observed completion.

## Offline Regression

Before and after testing, the model, tests, live gates and recorded production entry points matched their listed baselines. No source or test was edited. Exact commands and observed results:

```powershell
node --test --test-concurrency=1 tests/stageAOfflineSecurityModel.test.mjs tests/stageAReadOnlyTransport.test.mjs
npm run lint
```

The test command returned exit code `0`: **118 passed, 0 failed, 0 cancelled, 0 skipped**. This includes all 50 previous transport tests. The two once-excluded tests created inert temporary files in unique temporary directories, did not execute those files, and removed only their own directories. `npm run lint` (`tsc --noEmit`) returned exit code `0`. No unexpected warnings were observed. No tests were suppressed to obtain the result.

Coverage includes many modeled substitution, PID-reuse, malformed frame, cancellation, timeout, replay, interruption and gate cases. It does not cover the precise deadline-policy and equality, explicit authorization/wire binding, rejection-time retention and ID-coercion defects above; simulated concurrency is not OS concurrency. No new test or implementation was added under this read-only authorization.

## Proposed Native Feasibility Plan

**Proposal only; request and execution remain NO-GO until offline defects, authority review, threat-model decisions and the individually listed prerequisites are resolved.** All proposed resources must be uniquely owned synthetic disposable resources, with exact separately approved cleanup and no canary, live services, device, unrelated processes or production evidence. Stop on any unknown ownership, mismatch, access denial, timeout, unexpected side effect or unverifiable cleanup; preserve ambiguous resources for authority review. No system policy or ACL change is implicitly authorized.

| Test | Prerequisites and exact scope | Expected evidence / stop | Cleanup and risk |
|---|---|---|---|
| Windows process identity | Reviewed trusted launcher/observer and exact disposable executable/rights; one synthetic process only. | Handle-derived PID, creation time, owner/token and approved image evidence bound to a run; stop on mismatch or unavailable observation. | Close only owned handles and verify the approved process ended; PID reuse and image/path races remain risks. |
| Generic named-pipe peer | Separately approved helper, unique owned pipe and security descriptors; no ADB connection. | Independent connection/peer PID and process-generation correlation; stop on replacement or ambiguous binding. | Close owned pipe and helper only; impersonation, handle sharing and endpoint race risks. |
| Same-privilege resistance | Approved disposable same-account adversary and separate protected observer/evidence boundary; no real user data. | Explicit denied substitution, forged identity/evidence and observer interference observations; stop on any unexpected access. | Terminate only verified owned test processes; denial of one path does not prove universal isolation. |
| Observer separation and completion | Reviewed observer independence, rights and run/session binding; one bounded synthetic child. | Independent signaled wait, actual exit code and observer-owned close outcomes; stop on timeout, mismatch or ambiguous closure. | Release only owned handles; same-account separation and global handle absence remain unproven unless separately established. |
| Protected NTFS evidence | Separately approved disposable directory, owners, DACL/effective-access and parent/reparse model; no existing protected evidence. | Handle-bound object identity and separately observed allow/deny and protected staging; stop on unexpected access or path substitution. | Identity-bound cleanup of only test-owned objects; ACL and storage semantics can differ on target. |
| Durable replay / concurrency | Approved disposable store on reviewed NTFS boundary; synthetic claims only. | Independent duplicate-reservation and commit/flush observations under concurrent contenders; stop on ambiguity or unexpected duplicate success. | Preserve uncertain records; flush/rename and exactly-once assumptions remain risks. |
| Crash/restart recovery | Approved disposable isolated store and owned test processes with an exact interruption procedure. | Interrupted reservation/commit stays non-authorizing after restart; stop on promotion or lost provenance. | Identity-checked cleanup after review; no blind deletion of ambiguous state. |
| Actual ADB compatibility | Only after generic boundary acceptance and a distinct explicit device/server authorization, approved server lifecycle and private evidence handling. | Version/protocol and connection-to-server identity evidence for the actual approved endpoint; stop on server replacement, startup/restart ambiguity or device mismatch. | Close only owned client resources; remote operation may continue, and no existing server may be killed. A generic pipe result is not ADB proof. |

## Recommendations And Next Authorization

| Decision | Status |
|---|---|
| Offline synthetic implementation acceptance | **NO-GO** pending correction and focused review of the four findings. |
| Additional offline remediation | **YES**, under separate explicit authorization; do not modify code under this review. |
| Request native feasibility-test authorization | **NO-GO** until applicable offline acceptance, threat-model and disposable-test prerequisites are met. |
| Stage B2 execution | **NO-GO**. |
| Request device-preflight authorization | **NO-GO**. |
| Request physical lifecycle-test authorization | **NO-GO**. |
| Protected evidence publication | **NO-GO**. |
| Live Firebase integration | **NO-GO**. |
| Application publication | **NO-GO**. |

**Minimum next authorization:** separately approve a narrowly scoped offline-only change to [STAGE_A_OFFLINE_SECURITY_MODEL.mjs](STAGE_A_OFFLINE_SECURITY_MODEL.mjs) and its [tests](tests/stageAOfflineSecurityModel.test.mjs) for the four numbered findings, with bounded synthetic fixtures, no real transport or storage, and unchanged live gates. Record original hashes and preserve approved backups before edits. No native test, Stage B2, device, ADB, live service, protected publication or canary action is authorized by this review.

The final report SHA-256 is recorded and verified in the adjacent [checksum sidecar](ANDROID_STAGE_A_R2_OFFLINE_IMPLEMENTATION_ACCEPTANCE_REVIEW_REPORT.md.sha256.txt). No runtime or physical operation was performed.