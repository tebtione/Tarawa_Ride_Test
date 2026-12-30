# Android Stage B2 Offline Security Readiness Remediation Report

## Decision

**NO-GO for Stage B2 execution authorization.** The offline fixture model rejects inconsistent simulated evidence and never returns a runtime PASS, but it does not establish real isolation, parent-child provenance or native handle closure. A narrowly scoped operator-assisted policy review and, later, separately authorized disposable runtime verification may be requested; neither is authorized or executed by this report.

**Stage B1 remains INCOMPLETE.** The original synthetic canary cleanup remains formally deferred. The retained canary was not accessed, modified, renamed or deleted. No actual Stage B2 restricted process, Android device, APK build/install/launch, live Firebase, database, payment, account-deletion or publication operation was performed. No firewall, network, ACL, ownership, account or privilege setting was changed.

## Reference Verification

- [Stage B1 formal deferral report](ANDROID_STAGE_B1_FORMAL_CLEANUP_DEFERRAL_REPORT.md): supplied SHA-256 `727387056E268768FBA9C52451C5929E98EA3398050BD62EA31DA7748767B435` matched the report and sidecar.
- [Stage B2 authorization proposal](ANDROID_STAGE_B2_INDEPENDENT_PROCESS_COMPLETION_AUTHORIZATION_PROPOSAL.md): supplied SHA-256 `F37CCE26815DD8B9F70EEC89D3FD15990ADF797D6F51CDEBE3B7C00C281F1F83` matched the report and sidecar.

## Runtime Isolation

**Blocker 1: NO-GO.** No enforceable runtime policy was installed, changed or independently verified. A restricted Windows account, an empty subset of environment variables, static absence of network calls and operator assertions are not sufficient proof of isolation.

| Resource | Current evidence and remaining gap |
|---|---|
| Network / Firebase | The proposed script has no explicit network or Firebase calls, but runtime egress, child processes, IPC proxies and credential stores are not independently controlled or tested. |
| Production or rehearsal databases | No database operation occurred. Isolation from local TCP/IPC endpoints and inherited or stored credentials is unverified. |
| Android / ADB | No device or ADB command occurred. Filesystem, device-interface and IPC access to real ADB components are not independently denied by this session. |
| Retained canary / protected evidence | The prior operator-reported write-open denial covers one access path only. Read, other write/delete paths, parent races and effective rights were not established here; the canary was not accessed. |
| Other files and processes | Effective token rights, inherited handles, credentials and process access across all relevant objects remain unverified. |

Free native options include [Windows Firewall/WFP](https://learn.microsoft.com/en-us/windows/security/operating-system-security/network-security/windows-firewall/rules) for reviewed network policy, and [AppContainer isolation](https://learn.microsoft.com/en-us/windows/win32/secauthz/appcontainer-isolation) for a capability-oriented boundary. They are candidates, not verified controls for this specific PowerShell child. Firewall policy alone does not establish filesystem, credential, device, process or IPC isolation; AppContainer integration would require separate design, approval and runtime validation. Changing firewall/security settings or provisioning a different boundary was not authorized here.

## Parent-Child Assurance

**Blocker 2: NO-GO.** The existing [restricted-process observer](WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1) checks a probe-specific SID, creation time, executable path, arguments and exit outcome, but does not independently establish the full parent-child chain. The [existing watchdog evidence parser](STAGE_A_DEVICE_EVIDENCE.mjs#L150) binds mock/recorded process identity and heartbeat data, but its supplied observations are not themselves a trusted OS observer.

A future reviewed owner-side observer would need a unique run ID, approved executable and argument identity, restricted parent and child SIDs, retained process handles, handle-derived PIDs and creation times, trustworthy process-creation evidence, and a checked parent relationship. PID and console text alone are insufficient. Windows process IDs can be reused, and a reported parent PID alone does not establish an unspoofable creation chain. Missing, inaccessible, timed-out, substituted or inconsistent evidence must remain INCONCLUSIVE/FAIL. No such cross-account runtime observation was performed here.

## Process-Handle Lifecycle

**Blocker 3: NO-GO.** Microsoft documents [OpenProcess](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-openprocess), [GetProcessTimes](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-getprocesstimes), [GetProcessId](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-getprocessid), [WaitForSingleObject](https://learn.microsoft.com/en-us/windows/win32/api/synchapi/nf-synchapi-waitforsingleobject), [GetExitCodeProcess](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-getexitcodeprocess) and [CloseHandle](https://learn.microsoft.com/en-us/windows/win32/api/handleapi/nf-handleapi-closehandle). A future observer must obtain only approved rights, bind identity to the retained handle, observe a signaled process before accepting an exit code, and reject timeout, wait failure, invalid handles, access denial and ambiguous `STILL_ACTIVE` results. Closing a handle while a wait is pending has undefined behavior.

[SafeHandle](https://learn.microsoft.com/en-us/dotnet/api/system.runtime.interopservices.safehandle) is a suitable lifetime-management candidate, but `IsClosed` or `Dispose()` alone is not independent proof that every system-wide handle is closed, nor necessarily an externally attested native close result. A future design must verify its own handle-release outcome without double-closing an owned safe handle, and treat interruption, duplicate closure, failed closure or cleanup uncertainty as INCONCLUSIVE/FAIL. No native handle was opened or closed for an actual Stage B2 child in this session.

## Offline Implementation

The new `classifyStageB2SyntheticFixture` export in [STAGE_A_DEVICE_EVIDENCE.mjs](STAGE_A_DEVICE_EVIDENCE.mjs) accepts only a structurally exact `SYNTHETIC_MOCK_ONLY` fixture. It models separate parent/child PIDs, FILETIME-style creation values, SIDs, executable hashes, child arguments, parent relationship, mock handle-open/identity values, signaled completion, exit query, single close results and cleanup/resource-violation flags. It performs no process, filesystem, network or device operation and cannot authenticate caller-supplied observations.

Even a consistent fixture returns `classification: INCONCLUSIVE` with `simulation: CONSISTENT` and `reason: RUNTIME_EVIDENCE_REQUIRED`. Rejected/malformed fixtures also remain INCONCLUSIVE. This prevents this helper itself from certifying a runtime PASS, but it does not prevent a caller from misusing untrusted data or establish any OS security control. It is not wired to the Stage B2 observer, publication or a live acceptance path.

| File | Original SHA-256 | Updated SHA-256 |
|---|---|---|
| `STAGE_A_DEVICE_EVIDENCE.mjs` | `49C6AE7472A544BF51C9AC5DB32A5FD583B8B6BA3367B9F6100929D75B95012A` | `03B8E18F8C6AF333908B4B2DCD880FF1EAF3F784E448657B73484959F9653D3D` |
| `tests/stageADeviceEvidence.test.mjs` | `7739432AF913B86F7EF6B05807B8E0E3614E4FC6940BC3B75B4B0AEFE622928F` | `21A0CA73418AA8EE83DC84637BFEB4D7845D10D6DE276258A5DD431666856C3F` |
| `ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs` | `02D0247B51E4FEF217A293B7006B56FBF4658EF06586D07ED9F7FE4288AC45BD` | Unchanged; same SHA-256. |
| `WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1` | `FFAFD793B74F6D83B66CDFF0A4AB02D40978F031C0DD051E96C341E7A6897A89` | Unchanged; same SHA-256. |

The two modified originals were copied and hash-verified under `protected-backups/2026-12-30-stage-b2-offline-fixtures/`. The directory inherited the existing deny-delete-child rule and owner/SYSTEM/Administrators allow rules; this is not a complete effective-access audit. No existing ACL was changed.

## Tests And Evidence

| Check | Result |
|---|---|
| Focused synthetic lifecycle model | 28 passed, 0 failed, 0 skipped. The consistent case explicitly remains runtime INCONCLUSIVE. |
| Full touched parser plus existing mock-watchdog suite | 60 passed, 0 failed, 0 skipped. Watchdog cases use mock/synthetic processes, not the actual restricted Stage B2 probe. |
| TypeScript | `npm run lint` (`tsc --noEmit`) passed. |
| Syntax / editor diagnostics | `node --check` passed for the parser and test file; the existing ACL, restricted observer and owner-supervisor PowerShell scripts parsed with 0 errors. No relevant editor errors were reported. |

The fixture cases cover a consistent synthetic completion; wrong parent/child identity or SID; reused PID with changed creation time; timestamp, executable and argument mismatch; simulated access denial and invalid handle; timeout, failed exit query, nonzero and `STILL_ACTIVE` exit codes; missing completion; closure failure, duplicate closure and wrong handle; interruption; incomplete cleanup; unauthorized resource-access flag; and unexpected fields. They test supplied mock records only. They do not prove actual `OpenProcess`, process creation, access control, network isolation, native wait, exit status, `CloseHandle`, parent anti-spoofing or cleanup.

The broader full repository suite was not rerun: the change adds one isolated mock-only export and focused tests, while the complete touched parser and neighboring watchdog suites were run. The previously recorded offline baseline is historical, not replaced by this run.

## Proposed Separate Runtime Verification

1. **Separately authorized operator/security review, no child launch:** review the actual restricted token, effective firewall/WFP or AppContainer policy, local IPC/device boundaries, credential stores and inherited handles. Confirm a trusted observer path and explicit threat model. Do not change any policy, ACL or account under this report.
2. **Separately authorized disposable isolation probe:** only after policy review, use a throwaway synthetic context, harmless owner-controlled test resources and, if approved, a disposable loopback test endpoint. Do not access production credentials, real databases, Android/ADB, the retained canary or protected historical evidence. A failed, accessible or ambiguous denied-resource check is NO-GO. Any temporary policy or fixture setup requires its own approved scope and rollback; no existing security settings may be silently weakened.
3. **Separately authorized process/handle feasibility probe:** only after isolation controls are established, run a bounded synthetic child with an independently observed owner-held handle and trusted creation evidence. Verify SID, parent and child PID plus creation time, executable and arguments, wait result, actual exit code and the observer's own handle-release result. Include independently reviewed timeout, interruption, handle-closure and cleanup evidence. Do not terminate an unverified process or use console self-report as completion proof.
4. **Review before Stage B2:** any inaccessible observation, policy ambiguity, unexpected resource access, PID reuse/substitution, timeout, nonzero exit, closure uncertainty or cleanup failure is INCONCLUSIVE/FAIL. No protected publication or physical testing follows automatically.

## Recommendation

**GO to request a separately scoped operator-assisted policy review; NO-GO for actual Stage B2 execution authorization until all three blockers are resolved and independently verified.** Stage B1 remains INCOMPLETE and the retained canary remains untouched under this session's scope. Await explicit separate authorization before any runtime probe.