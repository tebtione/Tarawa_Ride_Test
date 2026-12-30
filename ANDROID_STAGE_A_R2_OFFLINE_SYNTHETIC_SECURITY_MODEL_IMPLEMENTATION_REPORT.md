# Stage A-R2 Offline Synthetic Security Model

## Owner Decisions And Preconditions

**OFFLINE SYNTHETIC IMPLEMENTATION COMPLETE; ALL RUNTIME GATES NO-GO.** The project owner explicitly accepted the following decisions for offline synthetic modeling only, not as independent security certification or actual runtime security:

1. Same-privilege attackers remain in scope, including endpoint substitution, forged identity/evidence, PID reuse, session substitution, replay, observer impersonation, identity changes and interference with incomplete transactions. Same SID alone is not trust.
2. Future runtime authorization requires an independent observer, OS-enforced separation, independently verified identity, protected evidence, independent completion/exit observation and run/session binding. A separate same-account process alone is insufficient. None is claimed established on Windows.
3. The trusted computing base assumes a trustworthy Windows kernel and OS enforcement. Compromised administrators, SYSTEM, kernel and trusted observer are outside the proposed protection boundary; restricted-account and relevant same-privilege attackers remain in scope.
4. Named pipes are accepted only as a future design candidate, not an actual ADB endpoint or authorization for pipe operations.
5. Offline synthetic identity, observer, streaming, replay and integration models and tests are authorized. They must not grant runtime authorization, activate transport or return runtime PASS.
6. Final acceptance requires the full relevant offline suite, final TypeScript check, unchanged live gates and production entry points, recorded hashes and explicit modeled-versus-runtime limitations.

Both reference reports and sidecars matched before implementation: [security review](ANDROID_STAGE_A_SECURITY_AUTHORITY_ENDPOINT_REVIEW_REPORT.md) `CB1100C9DC3E83A69346D4C437739D4AAAEAEEC8B410873FA5FC3B02BB4B36F5`; [design report](ANDROID_STAGE_A_OS_BOUND_IDENTITY_STREAMING_REPLAY_DESIGN_REPORT.md) `223E2AC340530B66A928034C796C19CE729998EF2C1D87E3D96C6B9155B112DC`. The owner decisions resolve the review's acceptance prerequisite for the limited synthetic phase; unverified runtime assumptions remain blockers, not acceptance. No other prerequisite requires a live operation for this offline-only work.

The authorized implementation candidates are new `STAGE_A_OFFLINE_SECURITY_MODEL.mjs` and new `tests/stageAOfflineSecurityModel.test.mjs`; neither existed before this phase. No existing source will be modified, so no original for either new file exists and no source backup is needed. The pre-edit live transport SHA-256 was `A3165C4873A34E0B490C1DA59A383EDC70D71EBB13A628E4E77F83CFC0ABC872`, matching the closed-gate baseline. Pre-edit hashes of related gates and launchers are recorded for final comparison.

Stage B1 remains **INCOMPLETE**; the retained canary remains deferred and must not be accessed. Native feasibility, Stage B2, physical preflight/lifecycle, protected publication, live Firebase and application publication remain **NO-GO**.

## Files And Integrity

| File | Original SHA-256 | Final SHA-256 | Status |
|---|---|---|---|
| [STAGE_A_OFFLINE_SECURITY_MODEL.mjs](STAGE_A_OFFLINE_SECURITY_MODEL.mjs) | Not applicable; new | `06F58EB55535D9D94752366892A5BE3F6994B15EFB2973BBFC38826452B08FE7` | Synthetic model; no imports or production hook. |
| [tests/stageAOfflineSecurityModel.test.mjs](tests/stageAOfflineSecurityModel.test.mjs) | Not applicable; new | `4111FD51F1A842DE4C8E40022DD3234B07E3F888383F8BDC5AA41203A41FC16F` | New isolated model tests. |
| [STAGE_A_READ_ONLY_TRANSPORT.mjs](STAGE_A_READ_ONLY_TRANSPORT.mjs) | `A3165C4873A34E0B490C1DA59A383EDC70D71EBB13A628E4E77F83CFC0ABC872` | Same | Unmodified; live factory remains closed. |
| [STAGE_A_FIXTURE_INTEGRATION.mjs](STAGE_A_FIXTURE_INTEGRATION.mjs) | `9C28B8A379E29D481263C9C848E90AF49E25EF0E230A16CAD320FD07B32B0A10` | Same | Unmodified; live parser gate remains false. |
| [scripts/physical-visual-evidence.mjs](scripts/physical-visual-evidence.mjs) | `DFE6D4759F4AACD1F4D0E4F58156730C9F4CC09AD86C16405D31D282FB297409` | Same | Unmodified; publication remains disabled. |
| [server.ts](server.ts) | `5A40F62C4646418537F7B3EC78311514250227C64387A37B50CED53DB3EBF0BA` | Same | Production entry point unchanged. |
| [package.json](package.json) | `229D049A777232AA18148018D6FEA93CFEB9A63C8D1FE425E29E603FF827498E` | Same | Scripts/dependencies unchanged. |
| [ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs](ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs) | `02D0247B51E4FEF217A293B7006B56FBF4658EF06586D07ED9F7FE4288AC45BD` | Same | Unmodified; disabled UI dump remains disabled. |

Only the two new files above and this report with its checksum sidecar were created for this milestone. No existing source was modified, so no existing-source backup or restoration was needed. A source search found the new model imported only by its test file. Its code contains no imports, sockets, pipes, process execution, filesystem calls or production launcher integration. The report's final SHA-256 is recorded in its detached sidecar; embedding its own hash in the report would change the bytes being hashed.

## Synthetic Model

- **Identity:** expected synthetic server account/SID, process ID and creation time, image label, endpoint/owner, generation and connection must match both opening and closing synthetic observations. Mock token attributes require a restricted low-integrity identity and no impersonation. The expected observer has a different fixture SID and explicit modeled separation, independent identity, evidence protection, lifecycle independence and same-account denial flags. Both observations and completion must match that expected fixture observer and the same run/session/request.
- **Same-privilege attacks:** fixture tests reject same-account endpoint substitution, server self-report, forged observer identity (including identical forgeries at both ends), PID reuse, session/connection substitution, changed process or observer identity, altered evidence flags, replay and interference with incomplete transactions. These are simulated comparisons of supplied values; the model cannot authenticate its own inputs or prove OS isolation against any real attacker.
- **Bounded streaming:** the injected one-message fixture protocol uses a one-byte version and four-byte big-endian payload length, with exactly the fixed UTF-8 payload `VISIBILITY_OK`. Fragmented input is accumulated in a newly allocated buffer of at most `maxFrameBytes + 5` bytes, with fixture limits of 256 payload bytes, 512 cumulative input bytes and 32 events. Simulated connection, per-read and overall deadlines are checked using supplied timestamps. Invalid version/length, malformed UTF-8, partial data, unexpected EOF, trailing input, late data, cancellation and interruption fail closed. Only the internal parser buffer is bounded; caller-allocated fixture data, the JavaScript heap and real OS streaming are not proven bounded. This is not an ADB protocol implementation.
- **Replay:** a branded in-memory store models synchronous reservation of run/session/request identities and `PENDING`, `COMMITTED`, `REJECTED`, `INTERRUPTED` and `CLEANED` states. Snapshot/restart is a copied in-memory object, not disk persistence. Pending records become interrupted on modeled restart; duplicate reservations fail. Modeled cleanup after the retention interval changes eligible completed/rejected records to a `CLEANED` tombstone, preventing reuse in that store. Ambiguous/interrupted records cannot be cleaned. Capacity is 128 records and fails closed at exhaustion. Concurrency tests exercise deterministic single-process contenders, not OS-level atomicity.
- **Integration:** opening identity must match before reservation; only then can the fixture stream and independent closing/completion claims be evaluated. Simulated crashes during reservation or commit and mocked write, flush or commit failures produce interrupted records. Every exposed model result carries `SYNTHETIC_MOCK_ONLY`, `liveAuthorization: false` and `classification: INCONCLUSIVE`; `CONSISTENT` and `COMMITTED` are fixture states, never runtime authorization or PASS. Unrecognized or missing evidence, unexpected schema or a forged store is rejected.

## Verification

| Check | Result |
|---|---|
| New synthetic model suite | **68 passed, 0 failed, 0 cancelled, 0 skipped.** |
| Complete relevant offline regression, including prior 50 transport cases | `node --test --test-concurrency=1 tests/stageAOfflineSecurityModel.test.mjs tests/stageAReadOnlyTransport.test.mjs`: **118 passed, 0 failed, 0 cancelled, 0 skipped.** Both previously excluded inert temporary-file cases were included. |
| TypeScript on final source | `npm run lint` (`tsc --noEmit`): **PASS**. |
| Editor diagnostics | No errors reported for either new file. |
| Gate and launcher integrity | All six existing hashes in the table matched their pre-edit baselines. Fixture-to-live-transport and fixture-to-publication bypass tests rejected activation. |

The test cases include valid modeled binding; wrong SID/process/PID generation; same-account endpoint/observer substitution; missing and contradictory evidence; malformed, oversized, truncated and trailing frames; EOF/deadline/cancellation; concurrent duplicate reservation; simulated restart, corrupted state, crash and mocked write/flush/commit failures; ledger exhaustion; incomplete completion; and attempted live-gate/runtime-PASS use. Tests do not establish Windows enforcement.

## Limitations And Remaining Work

The entire model is synthetic. Observer independence, token restrictions, endpoint ownership, process/connection binding, evidence protection and creation times are supplied claims, not independently obtained Windows evidence. A caller able to forge all expected and observed fixture values can make a fixture appear internally consistent; this never grants runtime authorization. Same-privilege attacker resistance is **not established**. Kernel/OS enforcement is assumed; compromised administrator, SYSTEM, kernel or trusted observer is outside the owner-approved protection boundary.

The replay snapshot is an unauthenticated in-memory object and can be copied or forged. Schema checks reject malformed state but cannot identify every well-formed semantic forgery. There is no actual atomic cross-process reservation, NTFS durability, crash recovery, ACL, reparse-point protection or independently protected evidence. A local journal alone cannot prove exactly-once side effects. Simulated commit interruption does not reproduce an OS write or partial durable transaction.

No actual named pipe or ADB connection, Windows token query, process observation, independent watchdog completion, observer-owned handle closure, protected evidence access or publication was performed. The fixture protocol does not bind run/session identifiers inside a real wire protocol. Its fixed one-message schema and synthetic clock require a separately reviewed real protocol, bounded stream and OS identity architecture. No live or physical safety conclusion follows from this milestone.

## Rollback

The only implementation files are the two new files listed above. To revert after a separate approval, first confirm their listed hashes and check for subsequent user changes; remove only those newly created files and preserve this report and historical evidence unless the owner explicitly directs otherwise. Do not reset the worktree, alter the closed gates, or access the retained canary. No rollback has been performed.

## Recommendations

| Decision | Status |
|---|---|
| Request offline implementation acceptance review | **GO to request**, limited to the synthetic model and its explicit limitations; this report is not independent certification. |
| Request native feasibility-test authorization | **NO-GO:** OS-bound identity/observer separation, same-privilege threat controls and disposable test design remain unverified. |
| Stage B2 execution | **NO-GO:** runtime isolation, trustworthy creation, completion and observer-owned handle closure remain unverified. |
| Request device-preflight authorization | **NO-GO:** actual ADB/server identity, bounded live transport and private evidence protections remain unresolved. |
| Request physical lifecycle-test authorization | **NO-GO:** device preflight, watchdog, safe capture and independent audit evidence are not accepted. |
| Protected evidence publication | **NO-GO:** protected NTFS, durable replay and independent completion are unverified; publisher remains disabled. |
| Live Firebase integration | **NO-GO:** separate project isolation, credential custody and provider/deployment review are required. |
| Application publication | **NO-GO:** physical, security, live integration and release requirements remain incomplete. |

**Minimum next authorization:** request an independent offline acceptance review of these synthetic models, their test coverage and limitations, with all gates unchanged. Any implementation of an OS-bound endpoint, native feasibility test, real protected storage, ADB or physical device action requires separate later authorization. No such action is authorized by this report.