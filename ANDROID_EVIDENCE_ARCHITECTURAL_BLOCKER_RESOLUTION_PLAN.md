# Android Evidence Architectural Blocker Resolution Plan

## Executive Summary

**Architecturally feasible, not operationally verified.** Windows 11 Home, local accounts, NTFS and the available PowerShell/.NET tooling can support the proposed owner/restricted-account architecture in principle. No operating-system upgrade or paid software is inherently required. This is not a finding that the current ACLs, cross-account process access, publication semantics or device evidence are ready.

The smallest candidate is to adapt the existing owner-side supervisor and restricted-account model, retain a trusted owner-held process handle, independently verify completion and cleanup, and publish a separate acceptance record only inside an operator-verified owner-controlled NTFS boundary. A restricted collector should send only bounded allowlisted data to the owner over an authenticated, access-controlled channel; it should not write directly to accepted evidence. Existing code is a starting point, not an accepted implementation.

**Current blockers:** the parent ACL is unreadable with the current token; effective restricted-account access is untested; no process-bound completion observer is integrated with this evidence flow; no verified race-resistant publication boundary exists; and the approved APK has no demonstrated independent audit export. Physical Android testing remains NO-GO.

## Scope And Integrity

This investigation was read-only except for this report and its checksum. No application or security source, ACL, ownership, account, permission, persistent configuration, historical evidence or APK was changed. No physical Android device commands, app launch or force-stop, APK installation, update, uninstall or build, live Firebase, production database, real GPS or payments were used. Tests were not rerun because they create fixture and runner evidence; historical test results are not current operational verification.

Reference SHA-256 values matched: [publication investigation](ANDROID_PROTECTED_SYNTHETIC_EVIDENCE_PUBLICATION_REPORT.md) `0915C201DE7EB4D5ECE120C59B4B0F8C9EDE1F394684AA2515790ADA38F202E0`; [secure evidence implementation](ANDROID_SECURE_EVIDENCE_CAPTURE_IMPLEMENTATION_REPORT.md) `0FB32743E0316591825941B9827A0745CB165AAB6E1062CAF44B2791B4012B10`; [UI-dump remediation](ANDROID_UI_DUMP_EVIDENCE_SECURITY_REMEDIATION_REPORT.md) `49EB3B4D4B12CF2900B1A57F82A078207093746782DF2680DA7FA9E0398B7C55`. The local approved APK remains 18,059,264 bytes, SHA-256 `C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803`.

## Exact Root Causes

| Blocker | Source and technical reason | Category |
|---|---|---|
| No enabled evidence publisher | [physical-visual-evidence.mjs](scripts/physical-visual-evidence.mjs#L72) always rejects publication. The schema accepts operator assertions, not independently authenticated app state. | Missing implementation and intentional containment. |
| Self-reported completion | [CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs](CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs#L103) accepts caller-provided directory, parent, child and cleanup verifier callbacks. Mock results do not establish an independent process or token. | Incorrect trust assumption if callbacks are treated as an authority. |
| Artifact mistaken for completion | [recoverSupervisorRun](CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs#L73) validates a committed artifact, not subsequent process exit. The [rename/recovery path](CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs#L217) can recover `COMMITTED` from file contents. A checksum detects accidental mismatch, not an authorized writer or successful process termination. | Missing independent completion binding. |
| Existing observer is for another probe | [WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1](WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1) validates a specific probe, executable, run and restricted SID and waits on a retained process object. It is not integrated with this publisher or its cleanup and acceptance decision. | Reusable technique, missing integration and cross-session validation. |
| Cleanup claims are not independent | [OWNER_SIDE_SUPERVISOR.ps1](OWNER_SIDE_SUPERVISOR.ps1#L260) writes fixed cleanup fields; its pending cleanup uses `SilentlyContinue` at [line 306](OWNER_SIDE_SUPERVISOR.ps1#L306). This does not independently verify every run-owned artifact, process or failed cleanup. | Missing verification and failure handling. |
| ACL preflight is incomplete | [OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1](OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1) checks selected rules but explicitly reports `unprivilegedDenied=false`. It does not evaluate all effective rights, bind operations to stable directory handles, or check every ancestor. | Missing implementation plus unperformed operator verification. |
| Parent and volume capability queries denied | `Get-Acl C:\TarawaRehearsal` returned `UnauthorizedAccessException`; `fsutil fsinfo volumeinfo C:` returned access denied under the current token. | Current-token access limitation. An elevated or otherwise authorized review may help, but success is not assumed. |
| Existing workspace is unsuitable as an assumed protected root | `C:\Users\tebak\OneDrive` and its `Desktop` child are reparse points and synchronized locations. | Location and trust-boundary issue, not proof of compromise. |
| Independent audit state unavailable | [OfflineCancellationAuditDiagnostics.tsx](src/components/OfflineCancellationAuditDiagnostics.tsx#L10) displays synthetic browser-storage diagnostics. Operator viewing/transcription does not independently authenticate the persisted store or prove financial effects. | Missing verified data interface, not established as an OS limitation. |

The existing [Android watchdog](ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs#L682) and [process/watchdog evidence parsers](STAGE_A_DEVICE_EVIDENCE.mjs#L150) provide useful fail-closed heartbeat, process identity and PID-reuse patterns. They are not integrated proof for a new owner-side publisher. Unsafe UI dumping remains disabled at [the existing gate](ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs#L898).

## Windows And NTFS Findings

| Observation | Result and limit |
|---|---|
| Windows | Microsoft Windows 11 Home, version `10.0.26100`, 64-bit. Home does not prevent use of NTFS ACLs, local accounts, PowerShell/.NET or Windows process APIs. Cross-account access and process-handle rights still require testing. |
| Accounts | `SALUT\tebak` and `SALUT\TRRehearsal` exist and are enabled. The current identity is `SALUT\tebak`; its current token is not elevated, although the account appears in local Administrators. `TRRehearsal` was not listed in Administrators. Interactive logon rights, credentials and its actual token/groups were not verified. |
| Volume | `Get-Volume` reports `C:` as healthy, fixed NTFS. The more detailed read-only `fsutil` query returned access denied. Hard-link behavior, atomic publication, directory durability and volume capability flags were not tested. |
| Candidate parent | `C:\TarawaRehearsal` exists and its directory entry is not marked as a reparse point. Its ACL was not readable in this session; ownership and inherited/parent delete or replacement rights remain unknown. |
| Evidence candidate | `C:\TarawaRehearsal\evidence` exists, is outside the known OneDrive path, is not marked as a reparse point, is owned by `SALUT\tebak`, and has protected inheritance. Its displayed ACL explicitly denies `TRRehearsal` FullControl and allows SYSTEM, Administrators and the owner FullControl. It had zero visible entries. Effective rights and future change races remain unverified. |
| Supervisor evidence candidate | `C:\TarawaRehearsal\supervisor-evidence` has the same owner and protected inheritance, is not marked as a reparse point, and explicitly denies `TRRehearsal` Modify and delete-child rights while allowing SYSTEM, Administrators and owner FullControl. It had two existing entries, which were not opened, altered or deleted. Effective access and parent replacement rights remain unverified. |
| Probe directory | `C:\TarawaRehearsal\synthetic-probe` is owner-controlled in its displayed ACL and grants the restricted SID ReadAndExecute; it is not shown to be a writable evidence staging directory. |
| Work directory | `C:\TarawaRehearsal\work` returned access denied. Its contents and ACL were not inspected. |
| Separate staging and acceptance | No separately designated, verified staging and acceptance pair was established. The two evidence candidates exist, but naming them as a secure pair without checking effective access and intended roles would be unjustified. |
| Synchronization and reparse | The candidate paths are outside the known OneDrive tree and visible path entries were not marked reparse points. Other sync or backup software, mount behavior, hidden ancestors and time-of-check/time-of-use races were not proven absent. |
| Tooling | `pwsh`, `icacls.exe`, `whoami.exe`, `Get-LocalUser` and `Get-Acl` are present. No paid dependency is identified. |

NTFS directory ownership and displayed ACEs are useful evidence, not an effective-access proof. An explicit deny for one SID does not substitute for checking its actual logon token, group memberships, file and directory rights, parent rights, reparse handling and restricted-account negative access. `C:\` grants Authenticated Users a CreateDirectories right at the root; this observation alone does not establish that the candidate parent can be replaced or deleted.

## Privileges, Capabilities And Threat Model

- **Missing code:** the evidence-specific supervisor, authenticated channel, independent completion/cleanup decision, persistent replay protection and safe recovery state machine do not exist as an integrated accepted implementation.
- **Current privileges:** the owner account is an administrator-group member but this session is not elevated. Parent ACL and `fsutil` access were denied. An authorized elevated owner or the actual security owner may be needed for inspection or repair; elevation may still fail under explicit deny or policy. Do not take ownership or change ACLs as an automatic remedy.
- **Without administrator privileges:** feasible where the selected directory's existing owner/DACL and the restricted process's security descriptor grant all required rights; not established here. An owner can often manage an owned object's DACL, but owner-rights ACEs, parent permissions and policy can change that result. A cross-user process handle and exit code may also be denied.
- **Windows edition and cost:** Home can use local accounts, NTFS ACLs, process handles and named pipes; a graphical local-user-management snap-in, domain join or Remote Desktop host is not a prerequisite. Current inspection found no need for a paid library or OS upgrade. Real Windows-specific behavior and a second interactive account still need validation.
- **Trusted:** Windows kernel and OS security enforcement, the approved owner supervisor, authorized operator, approved local binaries and the protected owner token. **Untrusted:** the restricted collector's input, self-reported status, process-supplied path or checksum, UI text and any ordinary file it can modify.
- **Limit:** another process running with the same trusted owner token, an elevated administrator, SYSTEM, a compromised kernel or a malicious operator is outside the proposed ACL boundary. NTFS ACLs cannot distinguish mutually untrusted processes holding the same effective owner identity. Hashes alone do not authenticate a writer. Independent observation of collector exit proves that process completed, not that the collector's claimed device facts are true.

## Proposed Independent Completion Architecture

1. The owner supervisor creates a fresh UUID and trusted monotonic deadline; it records an approved executable identity and no credentials in evidence. It starts the restricted collector through an approved separate-account mechanism or independently attaches before exit. Authentication is entered directly by the operator into Windows, never through an assistant or report.
2. The owner retains a process handle and binds PID, creation time, restricted SID, executable/arguments and run ID. It fails closed if access is denied, the process already exited, identity changes, PID reuse is possible, or the required owner handle cannot be retained. Cross-user query, wait and exit-code access are **not yet verified** on this machine.
3. The restricted side sends bounded synthetic-only allowlisted fields over a named pipe or equivalent channel with reviewed ACLs and peer identity. The owner validates in memory and rejects free text, unknown fields, sensitive data and unexpected provenance. Channel authentication and no-raw-file behavior must be independently tested; paging and OS logs are not claimed absent.
4. The owner alone creates sanitized, no-overwrite staging artifacts under an approved protected NTFS root using race-resistant handle-based resolution. It checks staged and final SHA-256 values, unique run/evidence IDs and persistent claims. Concrete Windows APIs, reparse flags, directory-handle behavior, NTFS rename/link semantics and crash durability require implementation review and testing.
5. After independently observing zero exit on the same bound process handle, the trusted owner checks watchdog/deadline state, channel closure and run-owned cleanup. Only then may it write a separate protected acceptance decision bound to the exact run, process identity, artifact digest and outcome. Missing, timed-out, interrupted, mismatched or cleanup-failed runs remain failed or inconclusive. A complete-looking artifact alone is never acceptance.
6. If the requirement also includes independent proof that the **owner supervisor itself** exited successfully after writing its decision, a separate trusted parent/observer must retain and observe the supervisor handle. A process cannot prove its own later exit by writing a success file beforehand.

This design can avoid giving the restricted account write access to evidence storage. It does not independently prove the truth of application data or the absence of real financial transactions. Those require a separately trusted data source and an explicitly authorized test scope.

## Existing Component Reuse

| Component | Available and historical evidence | Reuse decision |
|---|---|---|
| [OWNER_SIDE_SUPERVISOR.ps1](OWNER_SIDE_SUPERVISOR.ps1) | Present; current SHA-256 `56D7CA8ACD92AFD3712193FD35E235D41D1EDB6073C7C9B5E302274CD5723276` matches the earlier offline readiness report. It retains a process object, checks creation time/SID/arguments, waits for exit and uses a claim/pending/rename pattern. | Adapt patterns after review; current probe-specific arguments, cleanup assertions, ACL checks, recovery and acceptance semantics are insufficient. No cross-session execution was performed now. |
| [OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1](OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1) | Present; SHA-256 `B37DA13605B0F536951A29E72CDB9B9DD9F45CB1EBFDFFF159D35DD1A99FF741` matches the earlier readiness report. | Reuse as a limited preflight reference, not as effective-access proof. |
| [WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1](WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1) | Present; SHA-256 `FFAFD793B74F6D83B66CDFF0A4AB02D40978F031C0DD051E96C341E7A6897A89` matches the earlier report. | Reuse process-identity techniques only after adapting and validating them for the evidence process. |
| [CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs](CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs) | Present; SHA-256 `F8D269DD0933AE020ABFD88E918F2B1930C277DDC9B4E9C825F6A348E2417348`. Prior tests used synthetic callbacks. | Reuse schema/claim/integrity ideas only. Do not accept callback claims or `COMMITTED` recovery as independent completion. |
| [ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs](ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs) | Present; SHA-256 `02D0247B51E4FEF217A293B7006B56FBF4658EF06586D07ED9F7FE4288AC45BD`. | Preserve disabled UI dump and watchdog boundaries; future integration and current real-process health are unverified. |
| Existing protected directories | Two explicit-ACL candidates exist outside known OneDrive; parent ACL and effective access are not established. | Candidate locations only; do not assume approval or delete existing entries. |

## Architecture Comparison

Estimates are rough engineering-person-day ranges, excluding scheduling, separate security review and any newly discovered defects. All options use existing/free Windows and open-source tooling; no paid dependency is identified.

| Option | Guarantees and limits | Complexity / privileges | APK | Independent completion / protected publication | Physical criteria / estimate |
|---|---|---|---|---|---|
| A. Adapt existing owner supervisor and restricted account | Can separate restricted process from trusted owner and preserve current restrictions if reworked and independently verified; collector data itself remains untrusted. | Medium-high. Owner rights may suffice only if verified; elevated admin/security-owner involvement may be needed for inaccessible parent or ACL provisioning. | Can remain unchanged for host-only work; independent app-state export remains unresolved. | Achievable in principle with retained-handle observer, verified NTFS/pipe ACLs and separate acceptance; not available today. | Visual criteria possible with operator; audit and financial proofs remain limited. Roughly 5-10 days plus operator/security review. |
| B. New dedicated local trusted supervisor and separate directories | Same achievable boundary with cleaner isolation, but more new security-critical code and deployment. | High; likely owner-side provisioning and possibly admin for access/ACL setup. | Can remain unchanged for host-only work. | Achievable in principle, not yet implemented or verified. | Same app-data limitations as A. Roughly 8-15 days plus review. |
| C. Minimal synthetic-only Android diagnostic interface | Could expose a narrow run-bound synthetic audit snapshot; it must not expose raw hierarchy, identifiers beyond approved fields, credentials, real location or payment details. | High; native/app review and separately authorized build/install/testing. Windows controls from A or B still required. | Changes APK and requires separately authorized rebuild and install. | Interface alone does not verify host completion or protect publication; needs A or B. | Could improve audit ID/count/timestamp verification, but cannot alone prove no real financial transaction. Roughly 4-10 additional days plus host work and review. |
| D. Operator-assisted visual testing only | Minimizes captured data and can attest visible UI, but cannot independently prove internal audit durability, duplicate prevention or financial absence. | Low; no elevated rights inherently required for observation, subject to future device authorization. | No change required. | No independent app-state proof or protected publisher by itself. | Cannot satisfy the full requested acceptance criteria. Roughly 0.5-2 days for a bounded visual pass. |

**Recommendation:** A is the smallest credible base, after operator-assisted Windows verification. Use an owner-only sanitized staging model so the restricted collector does not need write access to accepted evidence. Keep C as a separately authorized contingency if a trustworthy host-only audit channel cannot be demonstrated. D can supplement but cannot replace independent internal-state evidence. Do not authorize physical testing until the required evidence architecture is accepted.

## Proposed Operator Commands (Not Executed)

These commands are proposals for a **later, separately authorized** Windows verification stage. They were not executed here. Do not run them against historical evidence or enter passwords into an assistant. Do not change ACLs, ownership or accounts as part of these commands. A failed or ambiguous result is a stop, not permission to weaken controls.

### A. Owner / Administrator Read-Only Inspection

Run in a PowerShell session started by `SALUT\tebak`; if a command is denied, a separately authorized elevated session or actual security owner may be needed. No UAC prompt is initiated by the commands. Expected: identity matches; NTFS is reported; every listed path is an ordinary directory; ACLs are readable and reviewed for all relevant principals and parents. An error, unknown SID, unexpected reparse point or unsafe parent right is **INCONCLUSIVE/STOP**. This output is not an effective-access test.

```powershell
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
if ($identity.Name -ine 'SALUT\tebak') { throw 'Wrong owner identity.' }
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
[pscustomobject]@{ Identity = $identity.Name; ElevatedAdmin = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) }
Get-Volume -DriveLetter C | Select-Object DriveLetter,FileSystem,HealthStatus
foreach ($path in @('C:\','C:\TarawaRehearsal','C:\TarawaRehearsal\evidence','C:\TarawaRehearsal\supervisor-evidence')) {
    $item = Get-Item -LiteralPath $path -Force -ErrorAction Stop
    if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Unsafe path: $path" }
    $acl = Get-Acl -LiteralPath $path -ErrorAction Stop
    [pscustomobject]@{ Path=$path; Owner=$acl.Owner; InheritanceProtected=$acl.AreAccessRulesProtected }
    $acl.Access | Select-Object IdentityReference,AccessControlType,FileSystemRights,IsInherited,InheritanceFlags,PropagationFlags
}
```

Risk: ACL listings can expose account names and do not establish effective rights or eliminate races. Rollback: none; the commands are read-only apart from normal Windows audit activity. If access remains denied, stop and involve the authorized security owner; do not use `takeown`, change ACLs, or retry elevation automatically.

### B. Restricted Account Token Inspection

Separately sign in as `SALUT\TRRehearsal` using the operator's normal Windows authentication. Run the following in that account's own PowerShell window; do not provide the password to the assistant. Expected: the SID matches, and the group/token output is reviewed for actual enabled, deny-only and privileged groups. This does not itself prove file access.

```powershell
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
if ($identity.User.Value -ne 'S-1-5-21-2370088039-1672668210-2177582017-1004') { throw 'Wrong restricted identity.' }
whoami.exe /user
whoami.exe /groups
```

Risk: token output identifies account/group SIDs; share only the minimum needed. Rollback: none; no account or ACL change is made.

### C. Optional Synthetic Canary Access Check

This is **not authorized by the present investigation** because it creates and later removes one synthetic test file. It requires separate explicit approval, prior review of the parent ACL and destination, and confirmation that no historical evidence is targeted. The owner creates a uniquely named canary only; it is not an acceptance artifact.

Owner window, `SALUT\tebak`:

```powershell
$ErrorActionPreference = 'Stop'
if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\tebak') { throw 'Wrong owner identity.' }
$runId = [guid]::NewGuid().ToString()
$canary = Join-Path 'C:\TarawaRehearsal\supervisor-evidence' "synthetic-acl-canary-$runId.txt"
$handle = [IO.File]::Open($canary,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
try { $bytes = [Text.Encoding]::UTF8.GetBytes("SYNTHETIC ACL CANARY`n"); $handle.Write($bytes,0,$bytes.Length); $handle.Flush($true) }
finally { $handle.Dispose() }
[pscustomobject]@{ Canary=$canary; SHA256=(Get-FileHash -LiteralPath $canary -Algorithm SHA256).Hash }
```

Restricted window: replace the placeholder with that exact nonsecret canary path. Expected: `WRITE_OPEN_DENIED`. An allowed handle is **FAIL** and is immediately closed without writing. Any other error is **INCONCLUSIVE**. Denial may occur on an ancestor; it does not prove all target rights, creation/deletion rights, reparse safety or effective access in other paths.

```powershell
$canary = 'C:\TarawaRehearsal\supervisor-evidence\synthetic-acl-canary-<UUID>.txt'
if ([Security.Principal.WindowsIdentity]::GetCurrent().User.Value -ne 'S-1-5-21-2370088039-1672668210-2177582017-1004') { throw 'Wrong restricted identity.' }
if ($canary -notmatch '^C:\\TarawaRehearsal\\supervisor-evidence\\synthetic-acl-canary-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.txt$') { throw 'Invalid canary path.' }
try {
    $handle = [IO.File]::Open($canary,[IO.FileMode]::Open,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try { Write-Output 'FAIL_WRITE_OPEN_ALLOWED' } finally { $handle.Dispose() }
} catch [UnauthorizedAccessException] { Write-Output 'WRITE_OPEN_DENIED' }
catch { Write-Output 'INCONCLUSIVE'; throw }
```

Risk: even a no-write open can create audit activity or encounter a lock; if unexpectedly allowed, it exposes a write-capable handle briefly. The canary is synthetic and must never be replaced with historical evidence. Owner rollback, only after confirming the approved parent remains trusted and separately authorizing cleanup: compare the exact path and SHA-256 with the values printed at creation, reject any reparse point or mismatch, and delete **only that run-owned canary**. Because path-based inspection and deletion can race, preserve the canary and stop if parent trust or identity is uncertain. Example after replacing both placeholders:

```powershell
$canary = 'C:\TarawaRehearsal\supervisor-evidence\synthetic-acl-canary-<UUID>.txt'
$expected = '<SHA256-FROM-CREATION>'
if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\tebak') { throw 'Wrong owner identity.' }
if ($canary -notmatch '^C:\\TarawaRehearsal\\supervisor-evidence\\synthetic-acl-canary-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.txt$' -or $expected -notmatch '^[A-F0-9]{64}$') { throw 'Invalid cleanup parameters.' }
$item = Get-Item -LiteralPath $canary -Force -ErrorAction Stop
if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Unsafe canary.' }
if ((Get-FileHash -LiteralPath $canary -Algorithm SHA256).Hash -cne $expected) { throw 'Canary changed; preserve it.' }
Remove-Item -LiteralPath $canary -ErrorAction Stop
```

This canary check is only one negative access observation. A complete assessment must also cover create, append, delete, delete-child, ACL/ownership changes, traversal, parent replacement and reparse behavior, under a separately reviewed plan and authorization. No broad permission reset or automatic rollback of ACLs is proposed.

## Skipped Offline Tests

The latest recorded offline run was **382 passed, 0 failed, 6 skipped**, not rerun in this read-only investigation. [run-offline-regression.mjs](scripts/run-offline-regression.mjs#L28) explicitly sets all three integration flags to `0`. The supplied 360/0/0 integrated rehearsal baseline was not independently verified here. None of the skips directly tests the owner-observer or NTFS publication blockers; none is a pass, and each blocks a current-run claim about its own integration behavior.

| Skipped test | Why / missing prerequisite | Safe future execution |
|---|---|---|
| Isolated PostgreSQL deletion saga, recovery, and multi-process enforcement | `RUN_ACCOUNT_DELETION_DB_TESTS` is not `1`; dedicated synthetic deletion database, role, key and guarded connection are not enabled. | Separate approval for an isolated synthetic PostgreSQL instance and test-only key; never production or live deletion. |
| Isolated project-scoped Firebase authentication and migrations | `RUN_ISOLATED_AUTH_TESTS` is not `1`; dedicated synthetic authentication DB and guarded isolated environment are not enabled. The suite creates a temporary database. | Separate approval, verified isolated database and strictly scoped project/emulator plan; no unapproved live Firebase. |
| Rehearsal database is locked to port 5433 | `RUN_REHEARSAL_AUTH_TESTS` is not `1`; dedicated rehearsal URL/role and protected isolated DB are absent from this profile. | Separate approval and independently verified loopback synthetic rehearsal cluster on the required port. |
| New passenger provisioning creates only passenger, link and audit in rehearsal | Same rehearsal gate and dedicated synthetic DB/role. | Same isolated rehearsal authorization; test creates and cleans synthetic records. |
| Existing email provisioning returns no account and creates no mapping | Same rehearsal gate and dedicated synthetic DB/role. | Same isolated rehearsal authorization; confirm only synthetic fixture accounts exist. |
| Identity approval is transactional and denies unauthorized passenger reviewers | Same rehearsal gate and dedicated synthetic DB/role. | Same isolated rehearsal authorization and synthetic reviewer fixtures. |

## Ordered Readiness Plan

1. **Operator, separately authorize Windows verification:** approve threat model, candidate paths, identities, no-touch historical evidence rules and which read-only commands will run. Stop on unknown principals, denied metadata or unexpected reparse points.
2. **Owner/security owner, separately authorize inspection:** run proposed read-only owner queries. If denied, request an authorized elevated or security-owner review; do not modify ownership or ACLs automatically. Any ACL repair requires a separate reviewed change plan, captured original SDDL and explicit rollback authority; do not improvise commands.
3. **Restricted-account operator, separately authorize negative access tests:** verify actual token and, if approved, use only a unique synthetic canary. Stop if write is unexpectedly allowed, result is ambiguous, path identity changes or hash differs. Preserve the canary on uncertainty; clean up only the verified run-owned item under separate approval.
4. **Local source implementation, separately authorize:** adapt the existing supervisor for a run-bound restricted collector, owner-held process handle, verified pipe/peer identity, validated owner-only staging, independent cleanup and separate digest-bound acceptance. Keep synthetic and physical publication gates closed until reviewed. Back up the exact files and ACL state before edits.
5. **Offline security validation, separately authorize:** use synthetic fixtures and protected isolated directories to test ACL denial, reparse/parent swaps, replay, PID reuse, identity mismatch, timeouts, staging corruption, post-commit interruption, cleanup failure, no-overwrite, sentinel leakage and false-success prevention. Include real restricted-account negative tests only under explicit owner/operator approval. Stop on any ambiguous effective access or accepted incomplete run.
6. **Optional application interface, separate authorization:** only if a host-only independently verifiable audit channel proves insufficient, design an allowlisted synthetic audit export and request separate app-source, build and installation approval. Do not infer that this interface alone proves financial absence.
7. **Future physical Android validation, separate authorization:** after security acceptance, reverify device, approved APK, isolation, watchdog and operator checkpoints; do not launch or execute a ride without explicit scope. Preserve existing app data and evidence and stop on identity, isolation or provenance mismatch.
8. **Rollback:** preserve historical evidence and original source backups. On failure, leave gates disabled; remove only explicitly authorized, hash-verified run-owned synthetic fixtures in verified directories. Do not recursively delete, take ownership, reset ACLs or remove pending evidence whose ownership is uncertain. Any ACL rollback must use a reviewed original SDDL and a separately authorized operator procedure.

## Recommendations

1. **Architectural feasibility: GO for feasibility only.** Windows 11 Home and NTFS appear technically capable; current security and process behavior remain unverified.
2. **Request operator-assisted Windows security verification: GO.** Obtain separate authorization first; proposed commands above were not executed.
3. **Request trusted supervisor implementation: NO-GO until** the threat model, cross-account handle access and protected directory boundary are verified and approved.
4. **Request protected synthetic evidence publication implementation: NO-GO until** independent completion, ACL/effective-access, reparse and failure-recovery requirements are approved and the prerequisite Windows checks pass.
5. **Physical Android testing: NO-GO.** No secure accepted evidence path or independent audit source is established.
6. **Integrated live testing: NO-GO.** No live authorization or integrated readiness is established.
7. **Application publication: NO-GO.** Physical, evidence and integrated acceptance remain incomplete.