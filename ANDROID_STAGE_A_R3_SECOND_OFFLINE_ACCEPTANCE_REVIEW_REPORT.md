# Stage A-R3 Second Offline Acceptance Review

## Decision And Findings

**OVERALL OFFLINE SYNTHETIC ACCEPTANCE: NO-GO. ADDITIONAL OFFLINE REMEDIATION: REQUIRED. REQUEST NATIVE FEASIBILITY AUTHORIZATION: NO-GO.** The 150 existing offline tests and TypeScript validation passed, but the following static findings prevent acceptance of exact wire binding and canonical identifiers. They concern a fixture-only model; none establishes a live exploit, runtime PASS or actual Windows security guarantee. No source or test was modified in this review.

1. **Wire comparison is not byte-exact.** [parseStream](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L212) decodes the received payload using a UTF-8 `TextDecoder` and compares the resulting text with `authorization.wireText`. The decoder's default BOM handling can remove a leading UTF-8 BOM, so a framed payload with different bytes can decode to the same canonical text. The existing cases cover duplicate fields, whitespace and substitutions, not a BOM. This is a static finding, not a new executed adversarial test. **Minimum remediation:** compare the complete bounded payload bytes against independently captured canonical authorized bytes before decoding or processing, and add BOM/alternate-byte tests under separate authorization.
2. **Identity expectations remain mutable during stream processing.** [server](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L134) returns the caller's object; [integration](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L230) checks it against the authorization before parsing but retains that mutable reference. [parseStream](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L216) reads caller-supplied typed-array properties during parsing. A typed-array `length` accessor or other reentrant fixture object could mutate expected and closing identity references after the initial check; later comparison uses the mutated expectation. `exact` checks object properties but does not freeze or deeply snapshot all subsequent mutable inputs. No new adversarial execution was performed. **Minimum remediation:** snapshot validated primitive identity, observer, request and frame data into private bounded copies before processing, avoid invoking caller-controlled accessors during validation, rebind to the pinned authorization at completion, and add mutation/reentrancy tests. A forged coherent fixture still must never become runtime evidence.
3. **Canonical identifiers can admit a terminal line terminator.** The [fixture ID and SID regexes](STAGE_A_OFFLINE_SECURITY_MODEL.mjs#L1) use JavaScript `$`, which can match before a final line terminator. Consequently a value such as `fixture-run` followed by a newline can satisfy the regex despite not being canonical; short SID components followed by a final newline can also pass the subsequent length-based component check. The current tests cover whitespace-only and non-ASCII IDs, not this trailing-line-terminator case. **Minimum remediation:** enforce complete-string matching for all fixture ID, account and SID formats and test CR, LF and other terminal line separators. Primitive coercion rejection itself is substantially improved, but canonical validation remains incomplete.

## Baseline Integrity And Threat Model

The following four reports and their checksum sidecars matched the supplied hashes: [R3 remediation](ANDROID_STAGE_A_R3_FOCUSED_OFFLINE_SECURITY_REMEDIATION_REPORT.md) `0A9CCD981C9A524EAE2E2B18F13BF03D25877F48CE5F2D96F35C2EBD9C96E965`; [previous acceptance](ANDROID_STAGE_A_R2_OFFLINE_IMPLEMENTATION_ACCEPTANCE_REVIEW_REPORT.md) `EA56AAB9DC80DBC14F4BED0BB248DB362DF93848B5B36B5CF56AF85957181CF9`; [R2 implementation](ANDROID_STAGE_A_R2_OFFLINE_SYNTHETIC_SECURITY_MODEL_IMPLEMENTATION_REPORT.md) `5BC252801D02928264FC3729725201B377349917AC77AD0B4D965B0056D25ABB`; and [security architecture review](ANDROID_STAGE_A_SECURITY_AUTHORITY_ENDPOINT_REVIEW_REPORT.md) `CB1100C9DC3E83A69346D4C437739D4AAAEAEEC8B410873FA5FC3B02BB4B36F5`.

| Source / backup | SHA-256, before and after tests |
|---|---|
| [Synthetic model](STAGE_A_OFFLINE_SECURITY_MODEL.mjs) | `40554F104230D5B25859397CF5FA245FB7726453E9F0A834C13CEE24BD353C64` |
| [Synthetic tests](tests/stageAOfflineSecurityModel.test.mjs) | `8AA6F18279BC3C4D094251E1887A0D71FBFB963A5418D354C69D5C8F28EACBE4` |
| [Original model backup](protected-backups/2026-12-30-stage-a-r3-offline-remediation/STAGE_A_OFFLINE_SECURITY_MODEL.mjs.bak) | `06F58EB55535D9D94752366892A5BE3F6994B15EFB2973BBFC38826452B08FE7` |
| [Original test backup](protected-backups/2026-12-30-stage-a-r3-offline-remediation/stageAOfflineSecurityModel.test.mjs.bak) | `4111FD51F1A842DE4C8E40022DD3234B07E3F888383F8BDC5AA41203A41FC16F` |

Recorded hashes of the live transport, live parser integration, disabled publisher, production server and package scripts, and Android supervisor matched before and after the test run. The new model is imported only by its test module in the reviewed source search. The live transport factory, parser, unsafe UI dump and protected publication gates remain unchanged and closed.

The owner's accepted model retains same-privilege and restricted-account attackers in scope and requires future independent observation and OS-enforced separation. Compromised administrators, SYSTEM, kernel and trusted observer are outside that proposed protection boundary. No owner decision was changed. Stage B1 remains **INCOMPLETE**, original-canary cleanup is deferred, and the canary was not accessed; its present physical state was not independently checked.

## Four Remediation Decisions

| Area | Offline decision | Findings and limits |
|---|---|---|
| Deadlines | **GO for the narrow synthetic deadline correction**, not runtime acceptance. | `parseStream` enforces positive safe integers, connection/read maxima 5,000 ms and overall maximum 30,000 ms, exclusive equality, monotonic injected ticks, overflow checks and a final overall/approval check. Partial reads cannot extend the overall synthetic window. Actual OS clocks, real stream cancellation and production/ADB timeout values are not validated. |
| Authorization and wire binding | **NO-GO.** | Approval fixture pins version, IDs, observer/server, operation, scope, payload and expiry; completion checks identity and expiry. The independent-looking fixture is caller-created, not actual authority. The decoded-text/BOM and mutable-reference findings above prevent exact byte and TOCTOU acceptance. No digest is used as authorization. |
| Rejected retention | **GO for the narrow in-memory timestamp correction**, not durable replay acceptance. | Reservation and failure times are separate; rejected cleanup measures from failure. Unknown failure time blocks cleanup; pending/interrupted records cannot be cleaned; `CLEANED` tombstones preserve run/session/request/authorization IDs within the modeled store and snapshot. Snapshot authenticity, real durable NTFS semantics and cross-process concurrency remain unverified. |
| Strict identifiers | **NO-GO.** | Primitive-type checks prevent the previous regex coercion paths, but terminal line terminators can pass the regex anchors. Caller-controlled proxies/accessors are not trusted evidence and require separate handling. |

## Cross-Component Assessment

The current tests exercise valid identity with modified payload/operation/run/session, expired authorization, duplicate IDs, deadline equality, synthetic interruption and failure-time retention, same-account substitutions, missing observer independence and modeled resource exhaustion. The uncovered byte and mutable-reference cases above remain important interactions between authorization, framing and identity. The mocked authorization factory is publicly callable and cannot provide real independent authorization; fixture labels and boolean observer claims cannot prove OS separation.

The candidate returns only frozen result objects with `classification: INCONCLUSIVE`, `liveAuthorization: false` and a synthetic marker; malformed constructors throw rather than authorize. `COMMITTED` is only a simulated ledger state. A forged, schema-valid in-memory snapshot may model a committed record, but no production launcher imports the candidate and no runtime gate accepts such a record. The current review found no path in this model to runtime PASS, live transport activation, protected publication, an actual pipe/socket or ADB access. Same-privilege resistance, independent observer/process completion, OS-bound endpoint identity and protected evidence remain unverified.

## Regression And TypeScript

Exact commands:

```powershell
node --test --test-concurrency=1 tests/stageAOfflineSecurityModel.test.mjs tests/stageAReadOnlyTransport.test.mjs
npm run lint
```

The offline regression returned exit code `0`: **150 passed, 0 failed, 0 cancelled, 0 skipped**. This includes all previously passing 150 cases; none was modified or excluded. `npm run lint` (`tsc --noEmit`) returned exit code `0`. No unexpected warnings were observed. TypeScript validation does not establish JavaScript runtime security. The two existing inert-file tests created and removed only their own temporary directories; no ADB executable ran. No additional adversarial test was executed or added in this read-only phase.

Coverage gaps include leading-BOM/alternate encoded bytes, mutation or reentrant access after initial authorization checks, trailing-line-terminator IDs, actual asynchronous concurrency, authenticated replay persistence, native token/handle binding and real device/transport behavior. Supplied mock clocks, stores, tokens and observers are not OS guarantees; fixture buffer limits do not bound caller-allocated input or real network memory.

## Future Native Feasibility Scope

**Not ready to request and not authorized.** Because offline acceptance did not pass, the following is a non-executable scope outline, not an accepted native feasibility plan. Specific Windows access masks, token privileges, tools and cleanup must be approved after a reviewed implementation and threat model; do not assume Administrator elevation or new dependencies are necessary or sufficient. Windows 11 Home and free Windows/Node/.NET facilities are candidates, not demonstrated compatibility.

| Future property | Minimum prerequisites and proposed evidence | Potential host changes, risks, stop and cleanup |
|---|---|---|
| Generic named-pipe peer and OS-bound server identity | Separate approval of one disposable helper/pipe, endpoint ACL/owner, exact executable and minimal process/token/pipe-query rights. Independently bind connected peer PID to retained process generation/token and approved image; define how races and impersonation are addressed. Tools/native helper and privileges remain unselected. | A temporary helper/pipe and possibly approved isolated security configuration; stop on ambiguity, replacement, access denial or timeout. Close only owned handles and remove only verified owned resources. PID reuse, same-user handle sharing and image races remain risks. |
| Actual ADB identity and compatibility | A distinct later authorization naming approved ADB endpoint, server lifecycle, device scope and independently reviewed connection-to-server binding; generic pipe evidence alone is insufficient. Determine required client/server rights and approved existing tooling first. | A client/server or device connection would be a host/device action requiring explicit scope; stop on autostart/restart, endpoint or device mismatch. Close only approved owned client resources, never kill an unrelated server. Remote operation cessation is not implied by socket closure. |
| OS-enforced observer independence / process completion | Approved trusted observer, explicit token and process-query/wait rights, one disposable process, run/session binding and separate evidence authority. Demonstrate token separation, signaled wait, actual exit and owned-handle closure; exact privileges depend on reviewed API and account. | Temporary owned processes/handles; stop on missing provenance, impersonation, timeout or unverifiable closure. Clean up only identity-verified owned resources. A same-account second process alone is not independence. |
| Same-privilege attacker resistance | Explicitly authorized disposable same-account adversary, observer boundary and owned synthetic resources; no real user data. Define exact process/endpoint rights and test access paths before execution. | Temporary test processes/endpoints; stop on unexpected access or interference. Verify owned-process cleanup; denial of sampled paths does not prove universal resistance. |
| Protected NTFS replay / crash recovery | Separately approved disposable directory, ownership/DACL/effective-access policy, handle-bound path/reparse checks, atomic reservation design, retention and crash procedures; identify minimal file rights and reviewed tools before use. | Creation of temporary files and potentially separately authorized ACL setup; stop on conflicting objects, unexpected access, incomplete commit or uncertain identity. Preserve ambiguous records; clean only owned objects. Flush/rename behavior and storage durability remain platform-dependent. |
| Independent completion evidence | Approved evidence authority, immutable run/session/digest binding and verified observer, with explicit rights and storage prerequisites. Observe completed wait, exit status, owned-handle release and cleanup independently. | Temporary owned evidence and handles; stop on missing/contradictory observation. Never promote a partial file or checksum to acceptance; preserve uncertain state. |

## Readiness And Next Authorization

| Decision | Status |
|---|---|
| Overall offline synthetic-model acceptance | **NO-GO**, due to the three findings above. |
| Additional offline remediation | **REQUIRED**, but not authorized by this review. |
| Request future native feasibility-test authorization | **NO-GO** until offline acceptance and the separately reviewed native prerequisites are satisfied. |
| Stage B2 execution | **NO-GO**. |
| Request device-preflight authorization | **NO-GO**. |
| Request physical lifecycle-test authorization | **NO-GO**. |
| Protected evidence publication | **NO-GO**. |
| Live Firebase integration | **NO-GO**. |
| Application publication | **NO-GO**. |

**Minimum next authorization:** a separate, narrowly scoped offline-only remediation and regression phase for the three findings, preserving all live gates and the same-privilege threat model. The acceptance decision must be independently revisited afterward. This report authorizes no implementation, native execution, ADB, device, protected evidence, live service or canary action.

The final report SHA-256 is recorded and verified in the adjacent [checksum sidecar](ANDROID_STAGE_A_R3_SECOND_OFFLINE_ACCEPTANCE_REVIEW_REPORT.md.sha256.txt); embedding its own hash in this report would change the bytes being hashed.