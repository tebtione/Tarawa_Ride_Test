# Stage A-R4 Byte Binding, Mutation and Identifier Remediation

## Decision

**GO to request a third offline acceptance review**, subject to separate explicit authorization. This report does not declare overall acceptance. The changes are synthetic-only; model results remain `INCONCLUSIVE` and `liveAuthorization: false`. All seven existing readiness gates remain **NO-GO**, and Stage B1 remains **INCOMPLETE**. The retained canary was not accessed; its current physical state was not independently checked.

## Baseline And Backups

All four reference reports and their checksum sidecars matched the supplied hashes: [second acceptance](ANDROID_STAGE_A_R3_SECOND_OFFLINE_ACCEPTANCE_REVIEW_REPORT.md) `A6E1E33AB427581DFA161CC1E393CFB1312A38AD0CE8B407F1004801038F9B67`; [R3 remediation](ANDROID_STAGE_A_R3_FOCUSED_OFFLINE_SECURITY_REMEDIATION_REPORT.md) `0A9CCD981C9A524EAE2E2B18F13BF03D25877F48CE5F2D96F35C2EBD9C96E965`; [R2 implementation](ANDROID_STAGE_A_R2_OFFLINE_SYNTHETIC_SECURITY_MODEL_IMPLEMENTATION_REPORT.md) `5BC252801D02928264FC3729725201B377349917AC77AD0B4D965B0056D25ABB`; and [architecture review](ANDROID_STAGE_A_SECURITY_AUTHORITY_ENDPOINT_REVIEW_REPORT.md) `CB1100C9DC3E83A69346D4C437739D4AAAEAEEC8B410873FA5FC3B02BB4B36F5`.

The second review identified decoded-text comparison, mutable expected identity references during parsing, and potentially permissive regex end anchors in [STAGE_A_OFFLINE_SECURITY_MODEL.mjs](STAGE_A_OFFLINE_SECURITY_MODEL.mjs). Only that synthetic model and [its tests](tests/stageAOfflineSecurityModel.test.mjs) were modified. Before edits, verified backups were created at [model backup](protected-backups/2026-12-30-stage-a-r4-offline-remediation/STAGE_A_OFFLINE_SECURITY_MODEL.mjs.bak) and [test backup](protected-backups/2026-12-30-stage-a-r4-offline-remediation/stageAOfflineSecurityModel.test.mjs.bak); their hashes remained equal to the originals after testing. No ACL or ownership was modified.

| File | Original SHA-256 | Final SHA-256 |
|---|---|---|
| [STAGE_A_OFFLINE_SECURITY_MODEL.mjs](STAGE_A_OFFLINE_SECURITY_MODEL.mjs) | `40554F104230D5B25859397CF5FA245FB7726453E9F0A834C13CEE24BD353C64` | `5A7A69D5FC2ACD443F07F83E13901BD943ECF0B2775E2AF10DF8B0DF2253AA63` |
| [tests/stageAOfflineSecurityModel.test.mjs](tests/stageAOfflineSecurityModel.test.mjs) | `8AA6F18279BC3C4D094251E1887A0D71FBFB963A5418D354C69D5C8F28EACBE4` | `BB5A16668252B49D32E50E0B3A475D39D893F7B72C34562A72B50D28FD7B8C70` |

## Corrections

### Byte-Exact Binding

The independently branded synthetic authorization now privately owns a canonical UTF-8 byte snapshot derived from its fixed, versioned fixture representation. The received framed payload is copied into bounded private arrays and checked for exact length and byte equality against that snapshot before strict UTF-8 decoding. Frame version, length and size limits remain enforced. BOM-prefixed equivalent text, malformed UTF-8, replacement-character collisions, embedded NUL, extra or truncated bytes and noncanonical payloads are rejected. No hash or unkeyed digest is treated as authorization.

The fixture authorization factory is publicly callable and is not an actual trusted authority. The model remains synchronous and does not implement ADB framing or actual asynchronous I/O. It rejects shared-memory-backed and accessor-modified byte arrays; caller-provided data allocated before entry and the JavaScript runtime as a whole are not proven bounded. A real authorization channel and OS-enforced peer identity remain unverified.

### Mutation Resistance

Plain exact-shape inputs are copied from data-property descriptors into owned frozen snapshots. Server, observer, request and authorization identities contain only validated primitive fields; nested server, observer and token objects are independently validated/snapshotted rather than relying solely on a shallow freeze. Proxies and accessors are rejected before their traps/getters can be used as evidence in the modeled path. Bounded event arrays and byte chunks are copied before processing; shared buffers and custom byte-array properties are rejected. Opening and closing observations are checked against the authorization-pinned identity, and completion is checked against the same run/session/request and observer snapshot.

The tests cover attempted reentrant server, observer, session, completion and scope mutation; nested accessors, proxies and snapshot-array mutation; mutation of original fixture inputs; and a queued microtask after synchronous processing. The model has no asynchronous stream callback, so it cannot establish resistance to all real asynchronous races. JavaScript object snapshots and fixture labels do not establish OS-enforced observer separation or protection against a real same-privilege attacker.

### Canonical Identifiers

Fixture ID, SID and account validators now use explicit whole-string termination rather than `$`; no trimming, normalization or coercion was introduced. Tests cover CR, LF, CRLF, Unicode line/paragraph separators, whitespace, tabs, NUL/control characters, noncanonical Unicode, invalid primitive types, boxed strings and custom conversion objects across replay IDs, authorization fields and server/observer identifiers.

The pre-change newline probe **did not reproduce** the review's claimed acceptance on the installed Node version: it passed before remediation. The explicit whole-string checks were retained as defensive clarification and the broader terminator cases pass afterward. This report does not claim that the original newline behavior was observed as a failure.

### Previously Accepted Corrections

Synthetic connection/read maximums remain 5,000 ms and overall maximum remains 30,000 ms; equality is rejected and injected monotonic clock validation remains in place. Rejected-record retention still uses the established failure time, preserves run/session/authorization tombstones and blocks premature cleanup. Eager event snapshotting can fail before a trustworthy synthetic event time is established; such a rejection now records unknown failure time and cannot be cleaned, including after simulated restart. This is a conservative directly related retention safeguard, not an actual NTFS retention guarantee.

## Regression And Final Verification

Before implementation, three new probes ran against the original model: the BOM and reentrant expected-identity probes failed as expected; the trailing-newline probe passed. Probe exit code was `1`. The final focused R4 suite initially reported 29 passed; the added unknown-time retention case also passed in a focused run.

The complete final offline regression included all prior 150 cases and all new R4 cases:

```powershell
node --test --test-concurrency=1 tests/stageAOfflineSecurityModel.test.mjs tests/stageAReadOnlyTransport.test.mjs
npm run lint
```

Regression exit code `0`: **180 passed, 0 failed, 0 cancelled, 0 skipped**. `npm run lint` (`tsc --noEmit`) exited `0` on the final source state. No existing test was removed, weakened, skipped or excluded. Editor diagnostics reported no errors. The test selection includes the existing inert temporary-file cases; no ADB executable ran. TypeScript validation does not itself establish JavaScript runtime security.

The recorded live transport, live parser integration, disabled publisher, production server and package scripts, and Android supervisor hashes matched their pre-edit baselines. The model is referenced only by its test module in the reviewed source search. It imports only Node's built-in `node:util` for proxy/shared-buffer detection; no dependency was installed. No actual pipe, socket, ADB endpoint, native feasibility process, physical device, APK operation, live service, database, account/ACL change, protected evidence publication or canary access occurred.

## Remaining Limits And Rollback

The approved threat model still includes restricted-account and same-privilege attackers and requires independent observer evidence and OS-enforced separation for future runtime authorization. None is established by these fixtures. Expected authorization, token, endpoint and observer data are synthetic caller-supplied values, not authenticated Windows evidence. The replay ledger and snapshot are in memory, unauthenticated and not actual durable NTFS persistence or cross-process atomicity. Actual ADB endpoint identity, Windows isolation, protected storage, process completion and observer-owned handle closure remain unverified.

After separate rollback authorization, verify current source hashes against the final values above and inspect for subsequent user changes. Restore only the two verified originals from the listed backups using a non-destructive, individually reviewed procedure. Do not reset the worktree, alter live gates, remove historical evidence or access the canary. No rollback was performed.

## Readiness And Next Authorization

| Decision | Status |
|---|---|
| Request a third offline acceptance review | **GO to request**, subject to separate authorization; passing tests are not acceptance. |
| Request native feasibility-test authorization | **NO-GO:** OS-bound isolation, independent observer and disposable-test prerequisites remain unverified. |
| Stage B2 execution | **NO-GO.** |
| Request device-preflight authorization | **NO-GO.** |
| Request physical lifecycle-test authorization | **NO-GO.** |
| Protected evidence publication | **NO-GO.** |
| Live Firebase integration | **NO-GO.** |
| Application publication | **NO-GO.** |

**Minimum next authorization:** an independent, read-only third offline acceptance review of byte binding, mutation resistance, canonical identifiers and preservation of deadline/retention behavior. Any native endpoint, real transport, protected storage, ADB or physical-device action requires separate later authorization. None is authorized here.

The final report SHA-256 is recorded and verified in the adjacent [checksum sidecar](ANDROID_STAGE_A_R4_BYTE_BINDING_MUTATION_IDENTIFIER_REMEDIATION_REPORT.md.sha256.txt); embedding its own hash in this report would change the bytes being hashed.