# Stage A-R5 Synthetic Authorization Trust Boundary

## Pre-Implementation Role Design

**OFFLINE SYNTHETIC IMPLEMENTATION COMPLETE; ALL RUNTIME GATES NO-GO.** This is a logical fixture boundary, not Windows isolation or a claim that arbitrary code in one JavaScript process is an isolated principal. The owner-approved threat model retains same-privilege attackers and requires independent OS-enforced observation for future runtime authorization.

| Role | Permitted capability / owned state | Prohibited capability / trust assumption |
|---|---|---|
| Trusted test harness and issuer | Initialize the synthetic verifier domain, issue fixture authorizations, pin fixture policy and identity, construct requester-specific test sessions. | This capability must not be handed to the simulated requester. The harness and JavaScript runtime are trusted for the fixture; they are not independently secured Windows principals. |
| Synthetic verifier | Privately retain its issuer domain, pinned policy/authorization, clock, replay store and evidence, and compare requester-supplied fixture bytes. | Must not accept requester-supplied issuer, verifier, policy, clock, replay store or observer as trusted configuration. Every result remains runtime `INCONCLUSIVE` and `liveAuthorization: false`. |
| Simulated untrusted requester | Receive only a frozen, submit-only capability for its preconfigured fixture session; supply a bounded exact-schema synthetic request and byte events. | Cannot issue approval, choose trusted policy, replace verifier dependencies, access private authorization state or pass a different requester's authorization through the submit interface. Unrestricted code/import access within the same process is not modeled as an isolated principal. |

The authorized implementation is limited to [STAGE_A_OFFLINE_SECURITY_MODEL.mjs](STAGE_A_OFFLINE_SECURITY_MODEL.mjs) and [tests/stageAOfflineSecurityModel.test.mjs](tests/stageAOfflineSecurityModel.test.mjs). No live transport, native verification, ADB, device or publication path is authorized. Existing checksums and backups were verified before edits. Stage B1 remains **INCOMPLETE**; the retained canary remains untouched.

## Baseline And Files

The [third acceptance review](ANDROID_STAGE_A_R4_THIRD_OFFLINE_ACCEPTANCE_REVIEW_REPORT.md) and its sidecar matched `AC6E8685E43AB60DC37E618B895A5AE27306486F58298FF189428303135F67F3`; [R4 remediation](ANDROID_STAGE_A_R4_BYTE_BINDING_MUTATION_IDENTIFIER_REMEDIATION_REPORT.md) matched `CDCF81EA531F831FA94D76FBEFA7DDC2E131B1A22F2003A36CC03D2EADC7C5D9`; [second acceptance](ANDROID_STAGE_A_R3_SECOND_OFFLINE_ACCEPTANCE_REVIEW_REPORT.md) matched `A6E1E33AB427581DFA161CC1E393CFB1312A38AD0CE8B407F1004801038F9B67`; and [architecture review](ANDROID_STAGE_A_SECURITY_AUTHORITY_ENDPOINT_REVIEW_REPORT.md) matched `CB1100C9DC3E83A69346D4C437739D4AAAEAEEC8B410873FA5FC3B02BB4B36F5`. Each report's sidecar contents matched. The prior R4 backups were also verified.

| File | Original SHA-256 | Final SHA-256 |
|---|---|---|
| [STAGE_A_OFFLINE_SECURITY_MODEL.mjs](STAGE_A_OFFLINE_SECURITY_MODEL.mjs) | `5A7A69D5FC2ACD443F07F83E13901BD943ECF0B2775E2AF10DF8B0DF2253AA63` | `647330C3C1435879FCE9658F36959CFEABA5A7E9B584F76602518FB8D5D592DE` |
| [tests/stageAOfflineSecurityModel.test.mjs](tests/stageAOfflineSecurityModel.test.mjs) | `BB5A16668252B49D32E50E0B3A475D39D893F7B72C34562A72B50D28FD7B8C70` | `3D2D37501B9539A6F40AE43CFFD95928E2C23448AF960AAFAA2D282551B8D20A` |

The [model backup](protected-backups/2026-12-30-stage-a-r5-offline-remediation/STAGE_A_OFFLINE_SECURITY_MODEL.mjs.bak) and [test backup](protected-backups/2026-12-30-stage-a-r5-offline-remediation/stageAOfflineSecurityModel.test.mjs.bak) matched the original hashes before and after testing. No ACL or ownership was modified. The live transport, live parser integration, disabled publisher, production server and package scripts, and Android supervisor hashes matched their pre-edit baselines. The model remains imported only by its test module in the reviewed source search.

## Implementation And Requester Interface

The formerly independent raw authorization-creation and model-evaluation exports are now private to the module. A trusted `createTrustedSyntheticHarness` initializes an issuer domain. Its `issue` and `evaluate` capabilities are available to the trusted test harness and bind authorization tokens to that particular domain; a token from another domain is rejected by its verifier. Trusted setup also creates a requester session with pinned synthetic approval, request, identity, observer evidence, clock and completion, and a harness-owned in-memory replay store.

The simulated requester receives only a frozen object with `submit`. That method accepts exactly a synthetic request marker, the preselected requester ID and byte events; unexpected issuer, authorization, verifier, policy, scope, operation, clock, store, observer, callback or other fields are rejected. The session is single-use, including after invalid input, with no fallback. The requester is not given the issuer, evaluator, approval object, clock, replay store or observer fixtures. Existing byte snapshots, exact authorized wire matching, monotonic deadlines, ID checks and retention behavior remain in the underlying evaluator.

**Trust boundary and limitation:** the submit capability is a bearer object, and the requester ID is a synthetic label, not an authenticated operating-system identity. A recipient who obtains another requester's submit capability can invoke that capability. The exported `createTrustedSyntheticHarness` initializer is itself a trusted-test-harness capability: arbitrary code with module access can create its own domain and self-consistent synthetic fixture. It cannot issue a token accepted by a different pinned verifier domain, and all results remain `INCONCLUSIVE`/false; this does not protect against unrestricted code in the same JavaScript process. The model assumes the harness does not leak issuer/verifier capabilities to the simulated requester. Actual same-account attacker resistance and OS-enforced issuer/observer independence remain unverified and NO-GO.

## Requirement-To-Source-To-Test Traceability

| Requirement | Enforcement and source | Positive / adversarial coverage | Trust assumption and limitation |
|---|---|---|---|
| Trusted issuer and verifier domain | [trusted harness](STAGE_A_OFFLINE_SECURITY_MODEL.mjs) owns a private domain and verifier closure; raw issue/evaluate functions are no longer independent exports | Approved request succeeds only as synthetic `CONSISTENT`; foreign-domain token rejected | Harness initialization and module access are trusted; not OS separation |
| Requester capabilities and policy | Submit-only object, exact request schema, pinned setup and single-use closure | Self-issued/fabricated authorization, issuer/verifier/policy/scope/operation/clock/store/observer/callback injection and fallback all rejected | Possession of a submit capability is bearer access; requester label is not authenticated |
| Exact bytes and scope | Existing private authorized wire bytes, bounded copies and byte comparison | Existing R4 BOM/encoding/substitution cases plus R5 unauthorized-operation wire cases | Synthetic issuer can create coherent data in its own domain; no real authentication |
| Identity and observer | Existing primitive snapshots and modeled observer flags; trusted setup snapshots evidence | Prior identity/mutation cases and R5 contradictory observer / post-setup mutation | Synthetic claims are not independently verified tokens, processes or protected evidence |
| Deadlines and expiry | Existing injected clock, 5,000/5,000/30,000-ms maxima, exclusive boundaries and approval expiry | All prior R3 deadline tests and R5 expired approval | Fixture clock is controlled data, not real scheduling or remote cancellation |
| Replay and retention | Harness-owned in-memory store; prior tombstone and failure-time rules | Prior 180 tests plus duplicate approval across requester sessions | No cross-process atomicity, authenticated state, actual durable NTFS or crash proof |
| Live-gate isolation | Results remain `INCONCLUSIVE`/false; production factory and publisher unchanged | Existing live-gate tests plus R5 raw exports and cross-domain checks | No Windows endpoint, ADB or live policy is tested |

## Offline Verification

The original implementation lacked a trusted harness domain and exposed raw fixture creation/evaluation. New R5 tests were not run against the original before implementation; this is recorded rather than claiming a pre-change red run. The complete model and test diffs were inspected against their verified backups. Existing test assertions were retained; their fixture setup now obtains issuer/evaluator capabilities from a trusted harness.

Exact commands:

```powershell
node --test --test-name-pattern="R5" tests/stageAOfflineSecurityModel.test.mjs
node --test --test-concurrency=1 tests/stageAOfflineSecurityModel.test.mjs tests/stageAReadOnlyTransport.test.mjs
npm run lint
```

The focused R5 run returned exit code `0`: **22 passed, 0 failed, 0 skipped**. The complete relevant offline regression returned exit code `0`: **202 passed, 0 failed, 0 cancelled, 0 skipped**, including all prior 180 cases. `npm run lint` (`tsc --noEmit`) exited `0` on the final source state. No existing security test was removed, weakened, skipped or excluded; editor diagnostics reported no errors in the two modified files. TypeScript validation does not establish JavaScript runtime security. The existing inert temporary-file cases did not execute ADB.

No native feasibility test, pipe/socket or ADB operation, device action, APK operation, Windows security modification, protected publication, live service or canary access occurred. No dependency was installed. The canary's current physical state was not independently checked.

## Rollback And Recommendations

After separate rollback authorization, compare current source hashes with the final values above and inspect for subsequent user changes. Restore only the two verified originals from the listed backups using a non-destructive, individually reviewed procedure. Do not reset the worktree, alter live gates, remove historical evidence or access the canary. No rollback was performed.

| Decision | Status |
|---|---|
| Request a fourth offline acceptance review | **GO to request**, subject to separate explicit authorization; tests are not acceptance. |
| Request native feasibility-test authorization | **NO-GO:** actual OS-bound identity, same-privilege separation, observer independence and disposable-test design remain unverified. |
| Stage B2 execution | **NO-GO.** |
| Request device-preflight authorization | **NO-GO.** |
| Request physical lifecycle-test authorization | **NO-GO.** |
| Protected evidence publication | **NO-GO.** |
| Live Firebase integration | **NO-GO.** |
| Application publication | **NO-GO.** |

**Minimum next authorization:** an independent, read-only fourth offline acceptance review of the trusted-harness capability assumptions, requester interface and cross-domain tests. Actual Windows isolation, observer independence, durable NTFS replay protection and ADB endpoint security remain unverified and require separate later authorizations. None is granted here.

The final report SHA-256 is recorded and verified in the adjacent [checksum sidecar](ANDROID_STAGE_A_R5_SYNTHETIC_AUTHORIZATION_TRUST_BOUNDARY_REMEDIATION_REPORT.md.sha256.txt); embedding its own hash in this report would change the bytes being hashed.