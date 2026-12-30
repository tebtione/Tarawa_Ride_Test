# Stage A Offline Server Identity and Transport Remediation

## Decision

**OFFLINE FIXTURE IMPLEMENTATION COMPLETE; LIVE PREFLIGHT AND ALL SEVEN READINESS DECISIONS REMAIN NO-GO.** A simulated visibility model checks authorization, identity, bounded response and completion records entirely in memory. It never authenticates real evidence and always returns runtime `INCONCLUSIVE`. The existing live transport factory is unchanged and unconditionally rejects activation; the older compatibility wrapper still cannot activate it. No device action or runtime feasibility test is authorized by this report.

Stage B1 remains **INCOMPLETE**. The original canary cleanup remains formally deferred; the canary was not accessed, modified, renamed or deleted. No firewall inspection, native API availability check, actual Stage B2/native feasibility process, ADB command or server operation, network connection/listener, Android device action, APK rebuild/install/launch, token/profile/job creation, Windows policy/ACL change, protected publication or live Firebase/database/payment/account-deletion operation was performed.

## Baseline And Files

Both reference reports and their checksum sidecars matched the supplied values before changes: [native design review](ANDROID_STAGE_B2_ISOLATION_SECURITY_DESIGN_REVIEW.md) `73AB2E91D18817939F201355EBC73D37A9613E08490B91DF88007AC87AFB70C3`; [Stage A prerequisites](ANDROID_STAGE_A_PREFLIGHT_PREREQUISITE_REVIEW.md) `AFB5E4321D5705E10D9836075F28E12F3C10857BCF77EC63E0B5DCE29F1DB63D`.

| File | Before SHA-256 | After SHA-256 | Change |
|---|---|---|---|
| [STAGE_A_SERVER_IDENTITY_FIXTURE.mjs](STAGE_A_SERVER_IDENTITY_FIXTURE.mjs) | Not applicable; new file | `3DCEBA75D976CD940E8A1E19739E44C4EB986A42FE37776FD4B26A0F79557024` | New in-memory fixture model. |
| [tests/stageAReadOnlyTransport.test.mjs](tests/stageAReadOnlyTransport.test.mjs) | `993C57CC6E7F836DC89884FFD4D4194FC715B36DA170556B62CC0F96400D4601` | `1F184FBE04AA5EB1ABFBF61B2008806744E3D3A426FA29FB4C7AAF16ED677A3E` | Added focused mock and gate cases. |
| [STAGE_A_READ_ONLY_TRANSPORT.mjs](STAGE_A_READ_ONLY_TRANSPORT.mjs) | `A3165C4873A34E0B490C1DA59A383EDC70D71EBB13A628E4E77F83CFC0ABC872` | Same | Unmodified; live activation remains rejected. |

[STAGE_A_FIXTURE_INTEGRATION.mjs](STAGE_A_FIXTURE_INTEGRATION.mjs), hash `9C28B8A379E29D481263C9C848E90AF49E25EF0E230A16CAD320FD07B32B0A10` observed after testing, remains unmodified; its live parser profile gate is still false. [STAGE_A_WINDOWS_WATCHDOG.mjs](STAGE_A_WINDOWS_WATCHDOG.mjs) and the historical compatibility wrapper in [STAGE_A_FINAL_OFFLINE_READINESS_REPORT.md](STAGE_A_FINAL_OFFLINE_READINESS_REPORT.md) were not changed or executed.

## Fixture Behavior

`createOfflineServerIdentityFixtureHarness` is a synchronous, in-memory validator; it has no transport callback, socket, process, server or device operation. Its synthetic-only authorization includes authorization/run IDs, allowed visibility operation, modeled time window and bounds, and expected server instance, connection ID, executable hash, PID, creation time, fixture account/SID and isolation label. Opening, before-operation and after-operation observer fixtures must match those values and the run, use the synthetic observer/binding labels, and satisfy modeled freshness checks. Self-reported or runtime-labelled evidence is rejected.

Only `deviceVisibility` is modeled. Installation, launch, force-stop, data clearing and ride actions are not in its allowlist. Request IDs, operation, run, start/end timestamps, modeled outcome, independent-observer completion fixture, strict response object and encoded response-size limit are checked. Timeouts, interruption, missing completion, identity changes and malformed or unauthorized responses produce a rejected fixture. The harness maintains per-instance in-memory sets of consumed authorization, run and request IDs.

Every return is `classification: INCONCLUSIVE`. A structurally consistent scenario returns `simulation: CONSISTENT` with `RUNTIME_EVIDENCE_REQUIRED`; invalid or replayed scenarios return `simulation: REJECTED`. Neither result is an approved live transport, an authenticated observation or a runtime PASS. The synthetic candidate is not wired into the live factory, compatibility wrapper, watchdog, device transport or protected publisher.

## Offline Verification

| Check | Result |
|---|---|
| New focused identity/transport/gate selection | **33 passed, 0 failed, 0 skipped** on the final version. |
| Touched transport test file, in-memory selection | **48 passed, 0 failed, 0 skipped** as reported by Node. Two older tests that create temporary filesystem fixtures were excluded by the selection and are **not counted as passes or skips**. |
| `npm run lint` (`tsc --noEmit`) | **PASS**, before the final JavaScript-only run-ID replay adjustment; no TypeScript files were changed. |
| JavaScript syntax / editor diagnostics | `node --check` passed for the new module before subsequent syntax-validated test executions; no editor errors in the new module or touched test. |
| Existing live transport integrity | SHA-256 unchanged from baseline; fixture-shaped live activation and the wrapper-shaped factory invocation were rejected with the existing server-isolation gate. |

The focused cases cover valid synthetic binding; wrong executable, account, SID, PID or creation time; stale/future evidence and authorization; server or connection substitution; missing isolation/binding/completion; self-reported or runtime-labelled mock evidence; in-ledger authorization, run and request replay; unauthorized operations; oversized, malformed and mismatched responses; modeled timeout/interruption; and live-gate bypass attempts. The previously reported 60 mock regressions were not rerun. No broader suite was run because this milestone adds a separate fixture model and only touches the nearby transport test file.

## Explicit Limitations And Dependencies

- The model does not establish an OS connection-to-server binding, loaded-image identity, trusted account, real isolation, server lifecycle, live response streaming, process termination or actual elapsed time. All timestamps, identity sources, completion claims and transport outcomes are supplied fixture data.
- Replay prevention applies **only within one harness instance in the current process**. A new harness or process has a fresh ledger; there is no persistence, cross-process uniqueness, authentication or crash-recovery guarantee. Simulated response-size checking operates on already allocated in-memory data and is not a bounded real stream.
- Native Windows isolation needs an independently reviewed AppContainer/restricted-token capability and resource design, approved rights, trusted executable and separately authorized disposable runtime negative tests. The seven previously observed API exports alone prove none of these. See the [native design review](ANDROID_STAGE_B2_ISOLATION_SECURITY_DESIGN_REVIEW.md).
- Trusted process provenance requires an OS-bound connection-to-server identity and generation strategy, approved threat model and loaded-image/path assurance. A PID, self-report, port, console text or this synthetic label is not sufficient. The [Stage A safety correction](STAGE_A_TRANSPORT_SAFETY_CORRECTION_REPORT.md) records the current missing real connection binding.
- Independent watchdog completion requires a separately reviewed creator/observer protocol and retained process handle, identity binding, signaled wait, actual exit and timeout/interruption handling. The existing observer is probe-specific and is not a completion authority for another run.
- Observer-owned handle closure requires an explicit ownership/lifetime design and separately authorized runtime observation. A close result covers only the specific observer-owned handle, not all system-wide references.
- Protected evidence storage requires independent effective-access and parent/reparse protection, authenticated run/digest provenance, replay-safe staging, interruption recovery and trusted completion. `publishVisualEvidence` remains disabled; no protected acceptance is implied by fixture results.

## Readiness And Next Authorization

| Decision | Recommendation / next dependency |
|---|---|
| Request native isolation feasibility testing authorization | **NO-GO:** obtain security review of a concrete isolation/observer and disposable cleanup design first. |
| Execute actual Stage B2 | **NO-GO:** establish runtime isolation, trusted creation/provenance, process wait/exit and handle lifecycle. |
| Request independent Android device preflight authorization | **NO-GO:** design and independently review actual connection-to-server identity, bounded live transport and private evidence protections; retain the closed factory. |
| Request independent offline Android lifecycle authorization | **NO-GO:** resolve applicable transport, watchdog, isolation and independently authenticated evidence requirements. |
| Protected evidence publication | **NO-GO:** implement and validate separately approved protected storage and trusted completion without enabling the current disabled gate prematurely. |
| Live Firebase integration | **NO-GO:** separate project isolation, credential custody, provider and deployment review is required. |
| Application publication | **NO-GO:** physical/security acceptance, live integration and release authorization remain outstanding. |

The minimum next proposal is a **separate offline-only design and fixture authorization** for a Windows connection-to-server identity and generation binding threat model, plus a bounded-stream and durable replay design. Name trusted process/image evidence and interruption/cleanup rules, review the result independently, and retain all live gates. Any actual socket/server, process, native isolation or physical device verification requires its own later explicit authorization and disposable resources. This report grants none.