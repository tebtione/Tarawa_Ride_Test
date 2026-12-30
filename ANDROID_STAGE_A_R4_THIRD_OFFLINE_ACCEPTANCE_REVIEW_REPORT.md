# Stage A-R4 Third Offline Acceptance Review

## Decision

**OVERALL OFFLINE SYNTHETIC-MODEL ACCEPTANCE: NO-GO.** The three R4 code changes substantially address their narrow fixture defects and all 180 existing tests pass, but the requested independence of the *synthetic authorization issuer from the simulated untrusted requester* is not established by the model itself. The public [authorization fixture factory](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L158) can mint a branded fixture for caller-supplied expected server, observer, request and scope values; the same JavaScript caller can supply matching observations. The tests reject forged literal objects and mismatched claims, but do not model or enforce distinct trusted-issuer and untrusted-requester capabilities. This is a **synthetic trust-boundary coverage gap**, not an observed live vulnerability: all results remain `INCONCLUSIVE`, `liveAuthorization: false`, and the production factory remains closed.

**ADDITIONAL OFFLINE REMEDIATION / DESIGN REVIEW: REQUIRED. REQUEST NATIVE FEASIBILITY AUTHORIZATION: NO-GO.** A security authority may instead clarify and accept a strictly external trusted-test-harness assumption for this fixture, but this review does not silently assume or grant it. Consolidate the issuer/requester separation question and the related adversarial tests into one separately authorized offline phase; do not treat fixture branding as OS independence. No source or test was modified in this review.

## Integrity And Environment

All five supplied reference reports and their checksum sidecars matched the supplied SHA-256 values before review. Modified source, test, their approved backups and the recorded live gates and production entry points matched before and after the regression:

| Reference / file | Verified SHA-256 |
|---|---|
| [R4 remediation report](ANDROID_STAGE_A_R4_BYTE_BINDING_MUTATION_IDENTIFIER_REMEDIATION_REPORT.md) | `CDCF81EA531F831FA94D76FBEFA7DDC2E131B1A22F2003A36CC03D2EADC7C5D9` |
| [Second acceptance review](ANDROID_STAGE_A_R3_SECOND_OFFLINE_ACCEPTANCE_REVIEW_REPORT.md) | `A6E1E33AB427581DFA161CC1E393CFB1312A38AD0CE8B407F1004801038F9B67` |
| [R3 remediation](ANDROID_STAGE_A_R3_FOCUSED_OFFLINE_SECURITY_REMEDIATION_REPORT.md) | `0A9CCD981C9A524EAE2E2B18F13BF03D25877F48CE5F2D96F35C2EBD9C96E965` |
| [R2 implementation](ANDROID_STAGE_A_R2_OFFLINE_SYNTHETIC_SECURITY_MODEL_IMPLEMENTATION_REPORT.md) | `5BC252801D02928264FC3729725201B377349917AC77AD0B4D965B0056D25ABB` |
| [Security architecture](ANDROID_STAGE_A_SECURITY_AUTHORITY_ENDPOINT_REVIEW_REPORT.md) | `CB1100C9DC3E83A69346D4C437739D4AAAEAEEC8B410873FA5FC3B02BB4B36F5` |
| [Synthetic model](STAGE_A_OFFLINE_SECURITY_MODEL.mjs) | `5A7A69D5FC2ACD443F07F83E13901BD943ECF0B2775E2AF10DF8B0DF2253AA63` |
| [Synthetic tests](tests/stageAOfflineSecurityModel.test.mjs) | `BB5A16668252B49D32E50E0B3A475D39D893F7B72C34562A72B50D28FD7B8C70` |
| [Model backup](protected-backups/2026-12-30-stage-a-r4-offline-remediation/STAGE_A_OFFLINE_SECURITY_MODEL.mjs.bak) | `40554F104230D5B25859397CF5FA245FB7726453E9F0A834C13CEE24BD353C64` |
| [Test backup](protected-backups/2026-12-30-stage-a-r4-offline-remediation/stageAOfflineSecurityModel.test.mjs.bak) | `8AA6F18279BC3C4D094251E1887A0D71FBFB963A5418D354C69D5C8F28EACBE4` |

The recorded live transport hash `A3165C4873A34E0B490C1DA59A383EDC70D71EBB13A628E4E77F83CFC0ABC872`, live parser, disabled publisher, Android supervisor, `server.ts` and `package.json` hashes also matched their baselines. Source search found the synthetic candidate imported only by its test file. The factory still unconditionally rejects live activation, the live parser flag remains false, and protected publication and unsafe UI dumping remain disabled.

Current environment: Node.js `v26.15.0`; TypeScript `7.0.2`. The Node version **at the earlier R4 pre-change reproduction was not recorded**, so the current version is not asserted to prove that historical environment. The owner-approved threat model remains unchanged: same-privilege and restricted-account attackers are in scope; future runtime observation requires OS-enforced independent separation; compromised administrator, SYSTEM, kernel or trusted observer is outside the proposed boundary. Stage B1 remains **INCOMPLETE**, original-canary cleanup remains deferred, and the canary was not accessed; its current physical state was not independently checked.

## R4 Correction Decisions

| Correction | Decision within synthetic scope | Review |
|---|---|---|
| Byte-exact binding | **GO for the narrow byte-comparison correction; independent issuance remains INCONCLUSIVE.** | The factory encodes canonical fixture bytes into a private WeakMap-held array. The parser bounds length and cumulative input, copies chunks, verifies full frame length/version and compares payload bytes directly before fatal UTF-8 decoding. BOM, alternate replacement decoding, malformed UTF-8, NUL, truncated and trailing data cases are covered. This is a synchronous fixture, not real streaming or an authenticated authority. |
| Identity mutation resistance | **GO for the tested synchronous fixture boundary.** | `exact` snapshots own data descriptors and rejects proxies/accessors; server and observer fields are primitive snapshots; authorization pins its own copies; events and ordinary byte arrays are copied and shared-memory buffers rejected. Completion is checked against the pinned observer and request. No asynchronous I/O callback is implemented; the queued-microtask case runs after synchronous completion and does not prove real async or OS isolation. |
| Canonical identifiers | **DEFENSIVE HARDENING VERIFIED within synthetic scope.** | Primitive strings and explicit complete-string negative lookahead are used for IDs, SIDs and account fixture names before reservation and binding. Existing cases cover line separators, whitespace, controls, Unicode, boxed values and coercible objects. No trimming or silent normalization is used. |
| Prior deadlines / rejection retention | **VERIFIED WITHIN SYNTHETIC SCOPE.** | Connection/read maxima remain 5,000 ms and overall maximum 30,000 ms, with equality rejected and injected monotonic/overflow checks. Rejected retention uses `failureAtMs`; unknown failure time blocks cleanup; pending/interrupted records remain non-cleanable and tombstones prevent modeled reuse. Snapshot persistence is not NTFS durability. |

The earlier R4 pre-change probe used `store.reserve({ ...value.request, runId: 'fixture-run\\n' }, 100)` and expected `REJECTED`; it passed before the R4 implementation, so the alleged newline defect was **not reproduced**. The original validator used an anchored regex without the multiline flag; under JavaScript's non-multiline end-anchor semantics it already rejects that terminal newline. R4's explicit whole-string form is therefore classified as defensive hardening, not a confirmed reproduced vulnerability. The exact Node version used for that earlier probe was not captured; current `v26.15.0` is recorded separately.

## Requirement-To-Source-To-Test Traceability

Classifications below distinguish fixture behavior from actual OS properties; a synthetic PASS does not authorize runtime action.

| Requirement | Source | Existing test evidence | Classification |
|---|---|---|
| Exact shape, primitive and canonical IDs | [exact / fixture ID and SID](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L13) | R3 nonprimitive and R4 terminator/control loops | **DEFENSIVE HARDENING VERIFIED** within fixture scope |
| Server SID, PID, creation time, endpoint/generation and token | [server / evidence](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L142) | Wrong SID, PID reuse, endpoint/session substitution, token/impersonation cases | **VERIFIED WITHIN SYNTHETIC SCOPE**; OS identity unverified |
| Independent observer and protected evidence | [observer / evidence](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L151) | Changed/forged observer, missing separation and evidence flags | **INCONCLUSIVE** as independence: fixture flags are caller-supplied; OS separation requires native validation |
| Trusted issuer separated from untrusted requester | [authorization factory](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L158) | Forged literal fixture and mismatch tests; no role/capability separation test | **INCONCLUSIVE**; external trusted-harness assumption or a separately modeled boundary needs explicit review |
| Opening identity and replay reservation | [integration](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L271) | Identity mismatch, duplicate run/session/request, concurrent fixture reservation | **VERIFIED WITHIN SYNTHETIC SCOPE**; single-process model only |
| Bounded versioned frame and canonical bytes | [snapshotEvents / parseStream](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L193) | Fragmentation, lengths, BOM, invalid UTF-8, NUL, trailing/truncated data, shared-buffer and reentrant accessors | **VERIFIED WITHIN SYNTHETIC SCOPE**; caller allocations and actual transport remain outside bound |
| Deadline and interruption | [parseStream](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L223) | R3 1-ms-before/equal/after, invalid values, clock regression, CANCEL/INTERRUPT | **VERIFIED WITHIN SYNTHETIC SCOPE**; real scheduling/cancellation not tested |
| Final completion and exit | [integration](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L271) | Wrong completion/session/observer/exit, final deadline, interruption | **VERIFIED WITHIN SYNTHETIC SCOPE**; independent OS wait/exit not established |
| Replay, cleanup and restart | [store / transition](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L84) | Duplicate claims, interrupted/committed snapshots, unknown failure time, retention and tombstones | **VERIFIED WITHIN SYNTHETIC SCOPE**; forged valid snapshots, cross-process atomicity and durable NTFS are unverified |
| Runtime PASS / live authorization | [result constructor](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L9), [closed factory](STAGE_A_READ_ONLY_TRANSPORT.mjs#L140) | Synthetic integration rejects live factory/parser/publisher bypass attempts | **VERIFIED WITHIN SYNTHETIC SCOPE**; all returns remain `INCONCLUSIVE`/false |
| Native named-pipe, ADB, token, NTFS and live observer | No live implementation in the candidate | No such tests authorized | **NOT APPLICABLE TO SYNTHETIC SCOPE / INCONCLUSIVE for runtime** |

The synthetic path is: exact input/identity snapshot; comparison to the branded approval's pinned fields; opening observer fixture; in-memory reservation; bounded event snapshots and frame parsing; exact private-byte comparison; final injected-clock/expiry check; closing observer and completion fixture; then simulated commit or fail-closed rejection/interruption. Ambiguous or incomplete fixtures never grant live authorization. The current model processes synchronously, so a future real asynchronous implementation needs its own race, backpressure, memory, cancellation and OS identity review. JS built-ins and the test harness are assumed trustworthy; objects/claims are not OS-authenticated.

## Offline Regression And Coverage

Exact commands:

```powershell
node --test --test-concurrency=1 tests/stageAOfflineSecurityModel.test.mjs tests/stageAReadOnlyTransport.test.mjs
npm run lint
```

The complete existing offline regression returned exit code `0`: **180 passed, 0 failed, 0 cancelled, 0 skipped**. `npm run lint` (`tsc --noEmit`) returned exit code `0`. No unexpected warnings were observed. No test was modified, added, removed or excluded. The earlier BOM and reentrant expected-identity probes were recorded as failing before R4 and passing afterward; the newline probe passed even before remediation. The test runner's two existing inert-file cases created and removed only their own temporary directories; no ADB executable ran. TypeScript validation does not establish JavaScript runtime security.

Remaining coverage gaps are the trusted fixture-issuer versus simulated requester boundary, real asynchronous callbacks and memory/backpressure behavior, authenticated/restart-safe replay storage, actual endpoint-to-process generation binding, same-privilege Windows isolation, independent watchdog/process completion and owned-handle closure. `SharedArrayBuffer` rejection and plain-object snapshots are fixture protections, not proof against a compromised runtime or OS.

## Readiness And Single Next Proposal

| Decision | Status |
|---|---|
| Byte-exact authorization binding | **GO within the narrow synchronous synthetic byte-comparison scope**; independent fixture issuance remains **INCONCLUSIVE**. |
| Identity mutation resistance | **GO within the tested synchronous synthetic scope**; real async and Windows isolation remain unverified. |
| Canonical identifiers | **GO as defensive hardening within synthetic scope**; the original newline defect was not reproduced. |
| Overall offline synthetic-model acceptance | **NO-GO** pending resolution of the issuer/requester trust-boundary assumption. |
| Additional offline remediation / design clarification | **REQUIRED** unless the authority explicitly defines and accepts an external trusted-harness boundary for this fixture. |
| Request native feasibility-test authorization | **NO-GO**. Offline acceptance and reviewed native prerequisites are incomplete. |
| Stage B2 execution | **NO-GO**. |
| Request device-preflight authorization | **NO-GO**. |
| Request physical lifecycle-test authorization | **NO-GO**. |
| Protected evidence publication | **NO-GO**. |
| Live Firebase integration | **NO-GO**. |
| Application publication | **NO-GO**. |

**Consolidated minimum next authorization:** request one offline-only authority/design review of synthetic issuer versus untrusted-requester roles, including any narrowly scoped in-memory tests needed to demonstrate the chosen capability boundary; preserve all live gates. If the authority formally accepts an external harness assumption instead, document exactly who can mint fixture authorizations and which actors can supply request data. Any implementation edits or new tests require explicit separate authorization. Generic named-pipe feasibility, actual ADB endpoint binding, same-privilege Windows resistance, OS-enforced observer separation, protected NTFS replay/crash recovery and independent process completion all remain unverified and would each require a separately scoped later native authorization; no native proposal is ready while offline acceptance is NO-GO.

No native feasibility test, pipe/socket or ADB operation, device action, APK operation, Windows security modification, protected publication, live service or canary access occurred. The final report SHA-256 is recorded and verified in the adjacent [checksum sidecar](ANDROID_STAGE_A_R4_THIRD_OFFLINE_ACCEPTANCE_REVIEW_REPORT.md.sha256.txt); embedding its own hash in this report would change the bytes being hashed.