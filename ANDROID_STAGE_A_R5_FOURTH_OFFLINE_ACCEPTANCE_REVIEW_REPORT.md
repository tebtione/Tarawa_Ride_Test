# Stage A-R5 Fourth Offline Acceptance Review

## Decision

**OFFLINE SYNTHETIC-MODEL ACCEPTANCE: GO within the explicitly limited trusted-harness and bearer-capability model.** The trusted issuer and verifier are logically separated from the simulated requester interface, prior fixture corrections are preserved, and all 202 existing offline tests passed. This is not independent certification, actual Windows isolation, real authorization or acceptance of an ADB endpoint.

**Further offline remediation: NO-GO for requiring another implementation cycle based on this review.** No additional synthetic defect was established within the explicitly scoped model. Coverage and trust limitations below remain; a security authority may require additional review or tests before any native design is accepted.

**Request native feasibility-test authorization: NO-GO under the existing gate.** A proposal is outlined below for later security-authority review; neither that proposal nor offline acceptance changes the gate or authorizes execution. Stage B1 remains **INCOMPLETE**, with original canary cleanup formally deferred.

## Baseline And Environment

All five supplied reference reports and their checksum sidecars matched the supplied SHA-256 values before review. Modified source, tests, approved backups and recorded gates/production entry points matched before and after the regression:

| Reference / file | Verified SHA-256 |
|---|---|
| [R5 remediation report](ANDROID_STAGE_A_R5_SYNTHETIC_AUTHORIZATION_TRUST_BOUNDARY_REMEDIATION_REPORT.md) | `0DC1175EFC861911C998B12536683017514C4A106878614BDCEBD24F7BE04C45` |
| [Third acceptance review](ANDROID_STAGE_A_R4_THIRD_OFFLINE_ACCEPTANCE_REVIEW_REPORT.md) | `AC6E8685E43AB60DC37E618B895A5AE27306486F58298FF189428303135F67F3` |
| [R4 remediation](ANDROID_STAGE_A_R4_BYTE_BINDING_MUTATION_IDENTIFIER_REMEDIATION_REPORT.md) | `CDCF81EA531F831FA94D76FBEFA7DDC2E131B1A22F2003A36CC03D2EADC7C5D9` |
| [R3 remediation](ANDROID_STAGE_A_R3_FOCUSED_OFFLINE_SECURITY_REMEDIATION_REPORT.md) | `0A9CCD981C9A524EAE2E2B18F13BF03D25877F48CE5F2D96F35C2EBD9C96E965` |
| [Security architecture](ANDROID_STAGE_A_SECURITY_AUTHORITY_ENDPOINT_REVIEW_REPORT.md) | `CB1100C9DC3E83A69346D4C437739D4AAAEAEEC8B410873FA5FC3B02BB4B36F5` |
| [Synthetic model](STAGE_A_OFFLINE_SECURITY_MODEL.mjs) | `647330C3C1435879FCE9658F36959CFEABA5A7E9B584F76602518FB8D5D592DE` |
| [Synthetic tests](tests/stageAOfflineSecurityModel.test.mjs) | `3D2D37501B9539A6F40AE43CFFD95928E2C23448AF960AAFAA2D282551B8D20A` |
| [Model backup](protected-backups/2026-12-30-stage-a-r5-offline-remediation/STAGE_A_OFFLINE_SECURITY_MODEL.mjs.bak) | `5A7A69D5FC2ACD443F07F83E13901BD943ECF0B2775E2AF10DF8B0DF2253AA63` |
| [Test backup](protected-backups/2026-12-30-stage-a-r5-offline-remediation/stageAOfflineSecurityModel.test.mjs.bak) | `BB5A16668252B49D32E50E0B3A475D39D893F7B72C34562A72B50D28FD7B8C70` |

The recorded live transport hash `A3165C4873A34E0B490C1DA59A383EDC70D71EBB13A628E4E77F83CFC0ABC872`, live parser, disabled publisher, Android supervisor, `server.ts` and `package.json` hashes also matched their baselines. Source search found the synthetic candidate imported only by its test module. The live transport factory still rejects activation; the live parser flag is false; the protected publisher and unsafe UI-dump path remain disabled. Current Node.js is `v26.15.0`, TypeScript `7.0.2`.

The owner-approved threat model remains unchanged: restricted-account and same-privilege attackers are in scope; future runtime observation requires independent OS-enforced separation. Compromised administrator, SYSTEM, kernel or trusted observer is outside that proposed protection boundary. No owner decision was changed. The original security canary was not accessed; its present physical state was not independently checked.

## Trusted Harness And Requester Boundary

[createTrustedSyntheticHarness](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L331) creates a private issuer-domain object and a requester replay store. Its trusted-only `issue`, `evaluate` and `createRequester` methods are exposed to the trusted fixture setup, not on the returned requester. The former raw issuance and evaluation functions are no longer independent module exports. Authorization records carry the issuer-domain object and a foreign-domain token is rejected. Trusted setup pins approval, server/observer data, run/session/request, a synthetic clock, stream policy and completion fixture. The requester receives a frozen object with only `submit`; it accepts an exact synthetic marker, requester label and event array, closes after one attempt and rejects extra issuer/verifier/policy/authorization/clock/store/observer/callback fields.

This verifies **logical capability separation within the modeled requester interface**, not a sandbox against arbitrary code in one JavaScript process. The exported harness initializer is itself trusted: anyone with arbitrary module access can create a different synthetic domain and mint a self-consistent fixture there, but cannot use its token in an already established different verifier domain. The test harness must not hand the requester the trusted harness, module access or private setup objects. A submit capability is a bearer object: a party that obtains it can invoke it, and its requester ID is a fixture label rather than authenticated Windows identity. The model does not prove that same-privilege Windows processes cannot steal, duplicate or impersonate such a capability; that attacker remains in scope for later OS verification.

The R5 tests exercise the actual submit-only interface: approved synthetic request, forged/self-issued records, issuer/verifier/policy/scope/operation/clock/store/observer/callback injection, accessor rejection without execution, no fallback after failure, foreign-domain authorization, copied token as an extra field, mismatched requester label, substituted wire operation, post-setup mutation, expired approval, contradictory observer and duplicate session claims. Those tests support the scoped capability decision; they do not prove OS-enforced issuer or observer independence.

## End-To-End Assessment And Traceability

The synthetic flow is: trusted fixture initialization and issuer-domain creation; trusted approval and identity snapshots; issuance; construction of a submit-only requester; requester-supplied event input; exact schema and pinned identity/observer verification; in-memory replay reservation; bounded byte snapshots and frame parsing; exact private-byte matching; final synthetic deadline/expiry and completion checks; then modeled commit or fail-closed rejection/interruption. Every exposed result remains `SYNTHETIC_MOCK_ONLY`, `classification: INCONCLUSIVE` and `liveAuthorization: false`. A modeled `COMMITTED` state is not runtime authorization. No path in the reviewed candidate grants a runtime PASS or opens the live transport.

| Requirement | Source | Existing positive / negative tests | Classification |
|---|---|---|---|
| Trusted issuer and domain-bound verifier | [trusted harness](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L331) | R5 trusted request; foreign-domain token rejected | **VERIFIED WITHIN SYNTHETIC SCOPE** under trusted-harness assumption |
| Requester submit-only capability | [createRequester / submit](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L343) | R5 extra authorization, issuer, verifier, policy, scope, clock, store, observer and callback rejected | **VERIFIED WITHIN SYNTHETIC SCOPE**; bearer theft is not modeled as OS separation |
| Approval binding and expiry | [authorization fixture / evaluator](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L158) | R5 substituted operation and expired approval; prior cross-session cases | **VERIFIED WITHIN SYNTHETIC SCOPE** |
| Exact bytes, strict decoding, bounded frame | [snapshotEvents / parseStream](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L194) | R4 BOM, alternate decoding, malformed UTF-8, trailing/truncated bytes, shared buffers | **VERIFIED WITHIN SYNTHETIC SCOPE**; real I/O/backpressure requires native verification |
| Canonical identifiers / immutable fixture inputs | [exact / fixture ID and SID](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L13) | R4 terminal/control/Unicode, coercion, proxy/getter and mutation cases | **DEFENSIVE HARDENING VERIFIED** within fixture scope |
| Deadlines and monotonic clock | [parseStream](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L224) | R3 before/equal/after, invalid values and clock regression | **VERIFIED WITHIN SYNTHETIC SCOPE**; limits are not production/ADB timeout approvals |
| Replay reservation, failure-time retention and restart | [store / transition](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L84) | Duplicate session claims, interrupted/committed snapshots, unknown failure time and tombstones | **VERIFIED WITHIN SYNTHETIC SCOPE**; not durable NTFS or cross-process atomicity |
| Observer independence and completion | [evidence / evaluator](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L180) | Wrong SID, observer, token, completion and exit fixtures | **REQUIRES NATIVE VERIFICATION**; booleans and fixture claims are not OS observation |
| Actual same-privilege Windows resistance | No actual OS boundary in this model | Synthetic same-account substitution cases only | **REQUIRES NATIVE VERIFICATION**; threat remains in scope |
| Live transport, ADB and protected publication | [closed factory](STAGE_A_READ_ONLY_TRANSPORT.mjs#L140); disabled publisher | Existing fixture-to-live gate tests | **INCONCLUSIVE** for runtime; gates remain closed |

No additional synthetic implementation defect was established under the explicitly limited capability model. Remaining limitations are substantive for later work: trusted harness/module access is assumed, the requester capability can be copied if leaked, snapshots are unauthenticated in memory, modeled concurrency is not OS concurrency, and no actual token, endpoint, process, handle, protected storage or device was examined. These are not recast as verified protections or silently excluded from the runtime threat model.

## Offline Regression

Exact commands:

```powershell
node --test --test-concurrency=1 tests/stageAOfflineSecurityModel.test.mjs tests/stageAReadOnlyTransport.test.mjs
npm run lint
```

The complete existing offline suite returned exit code `0`: **202 passed, 0 failed, 0 cancelled, 0 skipped**. `npm run lint` (`tsc --noEmit`) returned exit code `0`. No unexpected warnings were observed. No test was added, changed, removed or excluded. Existing inert-file tests created and removed only their own temporary directories; no ADB executable ran. TypeScript validation does not establish JavaScript runtime security. The R5 implementation report records that its defect-specific tests were not run against the original before implementation; this review does not claim otherwise.

## Conditional Native Feasibility Outline

**Proposal only; the native-feasibility request and execution gates remain NO-GO.** The smallest potentially useful first test is a separately approved **generic disposable local named-pipe peer-identity observation**, with one owned helper and no Android phone, ADB endpoint, Firebase, canary or protected evidence. Before requesting it, the authority must approve a reviewed helper, exact security descriptors and cleanup, trusted-host threat model, race-handling and minimal rights. No specific helper or privilege escalation is approved or assumed. Windows 11 Home and free Windows/.NET facilities are candidates, not verified compatibility.

| Future test / security property | Required rights, tools and permitted operations to specify in later approval | Expected evidence / possible changes / risks / stop and cleanup |
|---|---|---|
| Generic named-pipe peer and endpoint ownership | Approved disposable helper and pipe; minimum pipe access plus process-query/synchronize and token-query rights actually available to the approved account. No blanket elevation. Review native peer-PID and process-generation APIs and exact tool hashes first. | Temporarily create only the approved helper/pipe; independently correlate connected endpoint, process handle, PID, creation time, account/token and approved image. Stop on denied access, PID/image ambiguity, endpoint substitution, timeout or unknown ownership. Close only owned handles and stop only identity-verified owned processes. Same-user handle sharing and PID races remain risks. |
| Actual ADB endpoint identity and compatibility | Separate later device/server authorization, approved endpoint, protocol, tool and server-lifecycle policy; rights depend on the accepted architecture. No generic pipe result substitutes for ADB evidence. | Possible client/server and device interaction; stop on server startup/restart ambiguity, endpoint mismatch or device mismatch. Close only approved owned client resources, never kill an unrelated server. Remote operation cessation is not implied by client closure. |
| OS-enforced issuer and observer independence | Reviewed separate principals/tokens, minimal token/process query and synchronization rights, protected evidence boundary and one disposable process. Any account/ACL provisioning requires a separate explicit authorization. | Potential temporary process and separately approved security configuration. Demonstrate that requester cannot alter trusted issuer, observer or evidence; stop on unexpected access or ambiguous identity. Restore only approved owned resources; same account alone is not independence. |
| Same-privilege attacker resistance | Explicitly approved same-account adversary and owned synthetic resources; exact process/endpoint/file rights and tool hashes specified before execution. | Temporary owned processes/endpoints; test defined substitution, impersonation and evidence-write paths. Stop on unexpected access and clean only verified owned resources. Sampled denials do not prove universal resistance. |
| Protected NTFS replay-state persistence | Approved disposable directory/volume, owner/DACL/effective-access policy and least file rights; reviewed native file/handle operations. ACL changes, if needed, require separate authorization. | Temporary files and possibly separately approved ACL setup. Observe identity-bound reservation, duplicate rejection and flush/commit evidence; stop on ambiguity or path substitution. Preserve uncertain state and clean only identity-verified owned objects. NTFS/driver durability is target-dependent. |
| Crash and restart recovery | Approved disposable store and owned test process, reviewed interruption method and rights; no unrelated process termination. | Interrupt only the authorized owned process at agreed points, then verify incomplete work is not promoted to success. Stop on unknown process identity or unexpected state; preserve ambiguous records for review. |
| Independent process-completion evidence | Approved creator/observer, minimum process query/wait rights and exact owned-handle lifecycle; no termination right unless separately justified. | Independently observe signaled wait, actual exit and observer-owned close/cleanup outcomes. Stop on mismatch, timeout or uncertain closure; close only owned handles. One close does not prove all system-wide handles are closed. |

## Decisions And Minimum Next Authorization

| Decision | Status |
|---|---|
| Synthetic authorization issuer independence | **GO within the trusted-harness synthetic scope**, not OS independence. |
| Requester capability-boundary acceptance | **GO within the submit-only bearer-capability model**, not protection against leaked capabilities or arbitrary same-process code. |
| Preservation of prior security corrections | **GO within synthetic scope.** |
| Overall offline synthetic-model acceptance | **GO within the documented trusted-harness assumptions only.** |
| Further offline remediation | **NO-GO for requiring another implementation cycle on the findings of this review**; authority may request additional tests. |
| Request native feasibility-test authorization | **NO-GO**, pending authority review and a separate explicit gate decision. |
| Stage B2 execution | **NO-GO.** |
| Request device-preflight authorization | **NO-GO.** |
| Request physical lifecycle-test authorization | **NO-GO.** |
| Protected evidence publication | **NO-GO.** |
| Live Firebase integration | **NO-GO.** |
| Application publication | **NO-GO.** |

**Minimum next authorization:** a security-authority review of the trusted-harness assumptions and the generic disposable pipe/peer-identity test design. Only a separate explicit operator decision may change the native-feasibility-request gate, and a further separately scoped authorization would be required to execute anything. Actual ADB identity, OS-enforced issuer/observer independence, same-privilege resistance, protected NTFS replay and independent completion remain unverified.

No native feasibility test, pipe/socket or ADB operation, device action, APK operation, Windows security modification, protected publication, live service or canary access occurred. The final report SHA-256 is recorded and verified in the adjacent [checksum sidecar](ANDROID_STAGE_A_R5_FOURTH_OFFLINE_ACCEPTANCE_REVIEW_REPORT.md.sha256.txt); embedding its own hash in this report would change the bytes being hashed.