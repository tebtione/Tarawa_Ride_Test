# Android Operator-Assisted Windows Security Verification Report

## Status

**READ-ONLY CHECKPOINTS 1-4 COMPLETE, OPERATOR-REPORTED.** The operator reported the parent and candidate-directory ACL configurations and restricted-session token groups and privileges after read-only inspections. The screenshots were visually verified by the operator and were not independently inspected by the assistant. The read-only stage is sufficient to request the narrowly scoped probes below, not to establish effective access, independent completion or publication readiness. No active permission probe, synthetic test child, supervisor launch or physical Android operation was performed.

## Host And Reference Verification

| Check | Result |
|---|---|
| Windows | Microsoft Windows 11 Home, version `10.0.26100`, build `26100`, 64-bit. |
| PowerShell | PowerShell Core `7.6.11`. |
| Current process | `SALUT\tebak`, SID `S-1-5-21-2370088039-1672668210-2177582017-1001`; current token is not elevated as Administrator. |
| C: volume | Healthy, fixed NTFS, reconfirmed read-only after checkpoint 4. Detailed volume capability flags and NTFS crash/atomic behavior remain unverified. |
| Approved APK | Local `app-debug.apk` is 18,059,264 bytes; SHA-256 `C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803`, matching the approved baseline. |

The reference checksums matched: architectural plan `6F432189C98A94FC1CDA58817650E560998E01277BE4D9D3AE94EBB679185321`; publication report `0915C201DE7EB4D5ECE120C59B4B0F8C9EDE1F394684AA2515790ADA38F202E0`; secure evidence report `0FB32743E0316591825941B9827A0745CB165AAB6E1062CAF44B2791B4012B10`; UI-dump remediation report `49EB3B4D4B12CF2900B1A57F82A078207093746782DF2680DA7FA9E0398B7C55`.

## Accounts And Process Snapshot

- `SALUT\tebak` is enabled, SID `S-1-5-21-2370088039-1672668210-2177582017-1001`, and was directly listed in local Administrators and Users. Administrator group membership is not the same as elevation of the current token.
- `SALUT\TRRehearsal` is enabled, SID `S-1-5-21-2370088039-1672668210-2177582017-1004`. The operator reports that the checked runas PowerShell token had the expected identity and SID, was not elevated, and displayed the ten groups and five privilege states listed at checkpoints 2 and 3. Other tokens, logon rights and effective filesystem access remain unverified; this is not proof of complete privilege isolation.
- Before the operator launched the runas session, a read-only process snapshot enumerated 206 processes and found no process whose successfully obtained owner SID matched the restricted account. Owner information was unavailable for 115 processes, so absence at that earlier point was **INCONCLUSIVE**, not verified. The operator subsequently reported launching restricted PowerShell.
- Whether the owner can retain and query a restricted process handle, independently observe exit and verify run-owned cleanup remains **UNVERIFIED**. No restricted child or supervisor was started.

## NTFS, ACL And Parent Findings

| Path | Current read-only observation |
|---|---|
| `C:\` | Operator reports an ordinary directory entry, not marked reparse; owner `NT SERVICE\TrustedInstaller`; protected inheritance. Authenticated Users have a root CreateDirectories ACE and an inherit-only ACE with signed mask `-536805376`. The operator also reports a capability-SID ACE. Their scope and limitations are analyzed below. |
| `C:\TarawaRehearsal` | Directory entry exists and is not marked reparse. The operator reports that an elevated read-only inspection found owner `BUILTIN\Administrators`, protected inheritance and the four explicit ACEs listed below. Effective access and replacement rights remain **UNVERIFIED**. |
| `C:\TarawaRehearsal\evidence` | Operator reports an ordinary directory entry, owner `SALUT\tebak`, protected inheritance, an explicit `TRRehearsal` FullControl deny, and SYSTEM, Administrators and owner FullControl allows. |
| `C:\TarawaRehearsal\supervisor-evidence` | Operator reports an ordinary directory entry, owner `SALUT\tebak`, protected inheritance, an explicit `TRRehearsal` Modify and DeleteSubdirectoriesAndFiles deny, and SYSTEM, Administrators and owner FullControl allows. |
| `C:\TarawaRehearsal\synthetic-probe` | Exists; ordinary directory entry; owner `SALUT\tebak`; inheritance protected. Explicit ACEs allow SYSTEM, Administrators and owner FullControl and `TRRehearsal` ReadAndExecute. It is not verified as evidence staging. |
| Workspace ancestors | `C:\Users\tebak\OneDrive` and its `Desktop` child are marked reparse points; the workspace directory itself is not. Candidate evidence directories are outside this known OneDrive path, but other synchronization, mount and race behavior were not established. |

The displayed ACEs are configuration observations, not independently demonstrated effective access. Restricted create, write, append, delete, delete-child, ownership/DACL change, parent replacement and redirect rights have not been actively tested. No separate protected staging and acceptance pair has been approved or verified. Effective access and path-race defenses remain blockers; the child ACEs above are separate point-in-time observations and are not proven by the parent inspection.

## Supervisor Prerequisites

The existing owner supervisor, restricted-process observer, ACL preflight, mock owner supervisor, Android watchdog, process-evidence parser and visual-evidence module were present and their hashes matched the architecture-plan values. Static inspection from the verified plan shows patterns for UUIDs, process handle retention, SID/start-time checks, exit observation, watchdog checks and SHA-256 integrity. This establishes only **static feasibility**: cross-account handle access, independent exit observation, trusted staging, acceptance, cleanup, watchdog integration and process-identity protection for the proposed evidence flow remain operationally unverified. The physical UI-dump and evidence-publication gates remain disabled in the inspected source baseline.

## Operator Checkpoint 1: Parent ACL

**Completed, operator-reported.** The operator reports `SALUT\tebak`, `ElevatedAdministrator: True`, no command errors, and visually verified screenshots of the complete ACL for `C:\TarawaRehearsal`. The Administrator PowerShell 7 terminal remains open. The assistant did not independently inspect the screenshots or execute the elevated command.

```powershell
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($identity.Name -ine 'SALUT\tebak') { throw 'Wrong owner identity.' }
[pscustomobject]@{ Identity=$identity.Name; ElevatedAdministrator=$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) }
Get-Acl -LiteralPath 'C:\TarawaRehearsal' -ErrorAction Stop | Format-List Owner,AreAccessRulesProtected,Access
```

The reported parent owner is `BUILTIN\Administrators`; `AreAccessRulesProtected` is `True`. The operator reports exactly four ACEs, each `Allow`, `IsInherited: False`, `InheritanceFlags: ContainerInherit, ObjectInherit`, and `PropagationFlags: None`:

| Principal | FileSystemRights |
|---|---|
| `NT AUTHORITY\SYSTEM` | FullControl |
| `BUILTIN\Administrators` | FullControl |
| `SALUT\TRPgSvc` | ReadAndExecute, Synchronize |
| `SALUT\TRRehearsal` | ReadAndExecute, Synchronize |

This verifies the parent ACL configuration only as operator-reported evidence. It does not establish restricted effective access, parent replacement resistance, dynamic group membership, or the effective security of protected child directories. The operator reports that no ACL, ownership, account permission, system setting or physical Android state was modified.

## Operator Checkpoint 2: Restricted Token

**Completed, operator-reported.** The operator reports that PowerShell 7 launched under `SALUT\TRRehearsal` using runas, that the expected identity and SID matched, and that `ElevatedAdministrator` was `False`. The operator visually verified the complete output in a screenshot; the assistant did not independently inspect that screenshot. The inspection did not start a restricted synthetic test child or probe filesystem permissions.

```powershell
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
if ($identity.Name -ine 'SALUT\TRRehearsal' -or $identity.User.Value -ne 'S-1-5-21-2370088039-1672668210-2177582017-1004') { throw 'Wrong restricted identity.' }
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
[pscustomobject]@{ Identity=$identity.Name; SID=$identity.User.Value; ElevatedAdministrator=$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) }
$identity.Groups | ForEach-Object {
	$sid = $_
	try { $name = $sid.Translate([Security.Principal.NTAccount]).Value } catch { $name = 'UNRESOLVED' }
	[pscustomobject]@{ SID=$sid.Value; Name=$name; EnabledForAccess=$principal.IsInRole($sid) }
} | Format-Table -AutoSize
```

The operator reports ten displayed groups, all with `EnabledForAccess: True`, no unresolved groups, no unexpected privileged groups and no command errors:

1. `SALUT\None`
2. `Everyone`
3. `BUILTIN\Users`
4. `NT AUTHORITY\INTERACTIVE`
5. `CONSOLE LOGON`
6. `NT AUTHORITY\Authenticated Users`
7. `NT AUTHORITY\This Organization`
8. `NT AUTHORITY\Local account`
9. `LOCAL`
10. `NT AUTHORITY\NTLM Authentication`

These are operator-reported identity and group observations for that runas token. The separately reported privilege list is recorded at checkpoint 3. Neither inspection establishes effective filesystem access, child-directory protection or independent process completion. The operator reports no account, ACL, ownership, group membership, system setting or physical Android changes and no active filesystem permission probes.

## Operator Checkpoint 3: Restricted Token Privileges

**Completed, operator-reported.** The operator reports that the expected `SALUT\TRRehearsal` identity and SID matched, `ElevatedAdministrator` was `False`, and the following read-only query completed without errors. The complete output was visually verified by the operator via screenshot; the assistant did not independently inspect it. `whoami.exe` is a Windows utility, not a restricted synthetic test child.

```powershell
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
if ($identity.Name -ine 'SALUT\TRRehearsal' -or $identity.User.Value -ne 'S-1-5-21-2370088039-1672668210-2177582017-1004') { throw 'Wrong restricted identity.' }
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Unexpected administrator token.' }
[pscustomobject]@{ Identity=$identity.Name; SID=$identity.User.Value; ElevatedAdministrator=$false }
whoami.exe /priv
if ($LASTEXITCODE -ne 0) { throw 'Privilege query failed.' }
```

The operator reports five displayed privileges: one enabled and four disabled.

| Privilege | Reported state |
|---|---|
| `SeShutdownPrivilege` | Disabled |
| `SeChangeNotifyPrivilege` | Enabled |
| `SeUndockPrivilege` | Disabled |
| `SeIncreaseWorkingSetPrivilege` | Disabled |
| `SeTimeZonePrivilege` | Disabled |

The operator reports that `SeDebugPrivilege`, `SeTakeOwnershipPrivilege`, `SeBackupPrivilege`, `SeRestorePrivilege`, `SeImpersonatePrivilege` and `SeTcbPrivilege` were absent from the displayed list, with no unexpected powerful privileges observed. These observations apply only to the inspected token and do not establish filesystem effective access, child-directory security or independent process completion. The operator reports no security-setting changes, active filesystem probes, synthetic test child or physical Android operations.

## Operator Checkpoint 4: Candidate Directory ACLs

**Completed, operator-reported.** The operator reports PowerShell 7.6.11, identity `SALUT\tebak`, `ElevatedAdministrator: True`, no command errors, and four directories with `IsDirectory: True` and `ReparsePoint: False`. The complete output was visually reviewed by the operator through four screenshots; the assistant did not independently inspect those screenshots. No directory contents were inspected and no setting or filesystem content was changed by the checkpoint.

```powershell
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($identity.Name -ine 'SALUT\tebak' -or -not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Wrong owner identity or unelevated token.' }
[pscustomobject]@{ Identity=$identity.Name; ElevatedAdministrator=$true } | Format-List
foreach ($path in @('C:\','C:\TarawaRehearsal','C:\TarawaRehearsal\evidence','C:\TarawaRehearsal\supervisor-evidence')) {
	$item = Get-Item -LiteralPath $path -Force -ErrorAction Stop
	if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Not an ordinary directory: $path" }
	$acl = Get-Acl -LiteralPath $path -ErrorAction Stop
	[pscustomobject]@{ Path=$path; IsDirectory=$item.PSIsContainer; ReparsePoint=$false; Owner=$acl.Owner; InheritanceProtected=$acl.AreAccessRulesProtected } | Format-List
	$acl.Access | Select-Object IdentityReference,AccessControlType,FileSystemRights,IsInherited,InheritanceFlags,PropagationFlags | Format-List
}
```

The operator reports the following configuration. All displayed ACEs on the three rehearsal directories were non-inherited, had `ContainerInherit, ObjectInherit`, and `PropagationFlags: None`.

| Path | Owner / inheritance | Operator-reported ACEs |
|---|---|---|
| `C:\` | `NT SERVICE\TrustedInstaller`; protected | Authenticated Users Allow CreateDirectories; Authenticated Users Allow `-536805376` with `ContainerInherit, ObjectInherit, InheritOnly`; SYSTEM and Administrators Allow FullControl; Users Allow ReadAndExecute/Synchronize; an application capability SID Allow ListDirectory/Traverse/ReadAttributes/Synchronize. |
| `C:\TarawaRehearsal` | `BUILTIN\Administrators`; protected | SYSTEM and Administrators Allow FullControl; `TRPgSvc` and `TRRehearsal` Allow ReadAndExecute/Synchronize. |
| `C:\TarawaRehearsal\evidence` | `SALUT\tebak`; protected | `TRRehearsal` Deny FullControl; SYSTEM, Administrators and owner Allow FullControl. |
| `C:\TarawaRehearsal\supervisor-evidence` | `SALUT\tebak`; protected | `TRRehearsal` Deny DeleteSubdirectoriesAndFiles/Modify; SYSTEM, Administrators and owner Allow FullControl. |

### Root ACE Assessment

The signed mask `-536805376` is unsigned `0xE0010000`: it contains the Windows generic read, generic write, generic execute and DELETE bits; it does not contain generic all. Generic rights are mapped according to the object type. Because this ACE is marked `InheritOnly`, it is intended for inheritable descendant ACEs rather than direct access on the root itself. The separate root CreateDirectories ACE is an actual root-level grant to Authenticated Users. Neither observation alone proves a restricted account can replace an existing protected child.

The operator reports protected inheritance on the parent and both candidate directories, which is relevant to inheritance from the root; it does not verify existing child-file ACLs, future objects, all effective access, privileges or parent/path replacement races. The capability-SID ACE grants the reported list/traverse/read-attributes/synchronize rights and must be considered where a token contains that capability; it is not automatically a failure and is not assumed irrelevant. An earlier independent read-only snapshot listed capability SID `S-1-15-3-65536-1888954469-739942743-1668119174-2468466756-4239452838-1296943325-355587736-700089176`; the operator's current summary did not provide the full SID, so identity continuity was not independently confirmed. The inspected restricted token's reported group list does not by itself establish every app-container capability or effective access.

Checkpoint 4 is consistent with the previously observed configuration but is **not proof** that the candidate directories are safe staging or acceptance locations. No active permission probes or synthetic test child processes were executed.

## Skipped Offline Tests

The last reported offline baseline was 382 passed, 0 failed, 6 skipped; it was not rerun here. The supplied 360 passed, 0 failed, 0 skipped integrated rehearsal baseline was not independently verified. None of the six skips directly resolves the evidence security blockers. Each needs a separately authorized active integration test; current read-only verification does not supply its prerequisites.

| Skipped test | Missing prerequisite and impact |
|---|---|
| Isolated PostgreSQL deletion saga, recovery, and multi-process enforcement | Dedicated isolated synthetic deletion database, role, test-only key and enabled database test mode; separate authorization required. It does not independently verify evidence ACLs or completion. |
| Isolated project-scoped Firebase authentication and migrations | Dedicated synthetic authentication database and authorized isolated project/emulator plan; separate authorization required. Live Firebase remains unauthorized. |
| Rehearsal database is locked to port 5433 | Dedicated verified loopback synthetic rehearsal cluster and enabled rehearsal mode; separate authorization required. |
| New passenger provisioning creates only passenger, link and audit in rehearsal | Same isolated rehearsal prerequisites and synthetic fixtures; separate authorization required. |
| Existing email provisioning returns no account and creates no mapping | Same isolated rehearsal prerequisites and synthetic fixture accounts; separate authorization required. |
| Identity approval is transactional and denies unauthorized passenger reviewers | Same isolated rehearsal prerequisites and synthetic reviewer fixtures; separate authorization required. |

These skips do not themselves invalidate isolated host-evidence checks, but they prevent current-run claims about their database/Firebase integration behavior.

## Findings And Remaining Blockers

- **Verified:** reference hashes, local APK size/hash, host edition/version, PowerShell version, current non-elevated assistant-session owner identity, account existence/enabled status and NTFS volume. Checkpoints 1-4, including elevated operator identity, restricted token identity/groups/privileges and the four directory ACL/reparse configurations, are operator-reported, visually verified by the operator and not independently inspected by the assistant.
- **Failed:** no new active security test failed. The prior non-elevated parent ACL read was denied; the elevated operator reports that checkpoint 1 completed without errors.
- **Inconclusive:** restricted-process absence, effective access to evidence and parents, ability to replace or redirect paths, and impact of the current owner's privilege boundary.
- **Unverified:** other restricted tokens and logon rights, effective filesystem access, child-directory protections, cross-account process handles and exit status, independent cleanup, race-resistant protected staging and acceptance, atomic no-overwrite publication, and independent physical audit state.
- **Remaining blockers:** untested restricted effective access; unverified current capability-SID identity and applicable token capabilities; unverified existing child-file ACLs, parent/reparse races and effective child protections; no integrated independently trusted completion/cleanup observer; no accepted protected publication path. No active ACL or synthetic process probe is authorized by this stage.

## Proposed Separate Authorizations

The four read-only checkpoints and NTFS check are sufficient to request the following **separate, narrowly scoped** probes; they are not sufficient for security acceptance. Neither probe was run or is authorized by this report. Review the complete root capability SID/token applicability and existing child-file ACLs before relying on them for any acceptance decision; no extra read-only checkpoint is required merely to request the limited probes.

### 1. Synthetic Effective-Access Permission Probe

- **Scope:** one owner-created, unique, synthetic canary under `C:\TarawaRehearsal\supervisor-evidence\synthetic-acl-canary-<UUID>.txt`; then one restricted `FileMode.Open` / `FileAccess.Write` attempt on that exact existing file. Do not write to the handle. No historical evidence, other paths, ACLs, ownership or account settings are touched. This is a narrow write-open check, not an exhaustive permission assessment.
- **Accounts:** `SALUT\tebak` creates the canary only after verifying the approved parent, ordinary-file path, UUID and inherited file ACL; elevation should be avoided unless the separately approved plan explicitly requires it. `SALUT\TRRehearsal` performs the write-open attempt in its verified non-elevated token. The operator handles authentication directly; no password is supplied to Copilot.
- **Expected:** owner creates a new file exclusively with a fixed nonsecret synthetic marker, records its SHA-256, and confirms the exact path and ACL. Restricted write-open returns `UnauthorizedAccessException`. An unexpected successful open is immediately closed without writing and classified **FAIL**; missing path, other error, token mismatch or ambiguous result is **INCONCLUSIVE/STOP**.
- **Cleanup:** subject to explicit approval in the probe authorization, the owner may remove only the exact run-owned canary after independently rechecking path, regular-file/reparse status, trusted parent and original SHA-256. Preserve it and stop on mismatch or uncertainty. No recursive deletion or ACL reset. Path-based verification can race; a reviewed handle-bound cleanup mechanism is preferable.
- **Limitations:** denial can occur at an ancestor and does not prove all file or directory rights, create/append/delete/ACL-change permissions, parent replacement resistance, capability applicability or future race safety. The check does not authorize or validate evidence publication.

### 2. Independent Process-Completion Feasibility Probe

- **Scope:** one separately authorized, credential-free restricted synthetic child using the existing `C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1`, with a fresh UUID and `ObservationSeconds=60`; no owner-marker path, Android, Firebase, database, app launch or evidence publication. The owner observes that exact process with `WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1`, retaining its process handle and checking SID, start time, executable, arguments, run ID and exit code. This is a feasibility probe, not the finished evidence supervisor.
- **Accounts:** operator uses the verified non-elevated `SALUT\TRRehearsal` PowerShell 7 terminal to start exactly one child; `SALUT\tebak` uses the existing elevated owner PowerShell 7 terminal for the observer. The operator handles authentication directly and keeps both terminals open. Cross-account process-query and wait rights are not yet established; do not elevate or alter process DACLs to force a pass.
- **Paths and integrity:** no intentional evidence or canary file is created by the probe or observer; process metadata appears on the terminals. Before any separately authorized run, recheck the staged synthetic script SHA-256 `C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306` and observer SHA-256 `FFAFD793B74F6D83B66CDFF0A4AB02D40978F031C0DD051E96C341E7A6897A89`, their exact paths and ordinary-file status. The observer source is in the known OneDrive workspace, so hash checking alone does not eliminate a path-swap race. Windows/PowerShell may create ordinary audit or runtime temporary records; absence of all OS disk activity is not claimed.
- **Expected:** the child reports synthetic-only metadata for the matching UUID and restricted SID; the owner independently observes the matching process instance and zero exit on its retained handle before the 90-second observer timeout. A child self-report or complete-looking file is not independent completion. No evidence acceptance record is created.
- **Stopping and cleanup:** stop on hash, path, environment, SID, PID/start-time, arguments, run-ID or exit mismatch; premature exit, access denial, timeout or inability to retain a handle is **FAIL/INCONCLUSIVE**, not a reason to bypass checks. Do not kill an unverified process or retry automatically. Allow the identified bounded child to finish naturally; if it remains, preserve process details and seek separate authorization for any termination. There are no intended run-owned evidence files to delete.
- **Limitations:** a successful single probe demonstrates only the observed process-handle/exit behavior under those conditions. It does not authenticate device facts, establish watchdog or independent cleanup integration, prove NTFS publication security, or authorize physical testing.

## Recommendations

1. **Windows host security prerequisites: NO-GO pending verification.** The operator reported the inspected token identity, groups and privileges, but effective access and cross-account operations remain unverified.
2. **NTFS configuration readiness: NO-GO.** Parent and candidate ACL configurations are operator-reported, but effective permissions, child-file protections and path races are unverified.
3. **Request active synthetic ACL permission probe: GO to request** only the narrowly scoped canary write-open check above, with separate explicit authorization and reviewed cleanup.
4. **Request independent process-completion feasibility probe: GO to request** only the single synthetic child/observer check above, with separate explicit authorization and revalidated hashes.
5. **Request trusted supervisor implementation: NO-GO.** Independent completion and protected directory prerequisites remain unresolved.
6. **Request protected synthetic evidence publication implementation: NO-GO.** NTFS and completion prerequisites remain unresolved.
7. **Physical Android testing: NO-GO.**
8. **Integrated live testing: NO-GO.**
9. **Application publication: NO-GO.**

**Next authorization:** the operator may separately authorize either narrowly scoped probe above. Await that explicit authorization; do not execute either probe, change security settings, implement a supervisor, activate publication or perform physical Android testing under the read-only stage. No physical Android device commands or operations were performed, and the approved APK remains unchanged.