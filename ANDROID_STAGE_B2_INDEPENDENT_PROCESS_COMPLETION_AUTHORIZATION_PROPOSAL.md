# Android Stage B2 Independent Process Completion Authorization Proposal

## Decision And Scope

**NO-GO to request execution authorization until the prerequisites below are independently resolved and the command sequence is reviewed.** This document prepares a candidate operator plan only; it does not authorize or execute Stage B2. The operator approved preserving the original canary, but **Stage B1 remains INCOMPLETE**. The canary and its containing evidence directory are outside the proposed Stage B2 scope.

The candidate uses one 60-second synthetic child under `SALUT\TRRehearsal` and an elevated `SALUT\tebak` owner observer. It intends no Android, Firebase, database, payment, account-deletion or publication operation; no production credential; and no intentional evidence file or canary access. Ordinary Windows audit and PowerShell runtime temporary activity cannot be assumed absent.

## Component Review And Integrity

- The [assessment](ANDROID_STAGE_B1_CLEANUP_RESOLUTION_ASSESSMENT.md) matched the supplied and sidecar SHA-256 `94D6DEA110D1616C64254713AFAAE8E45D91A70F7AB6A7A492B8AA798B5E57FD`.
- The existing staged synthetic probe `C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1` was read-only hash-checked as `C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306`, matching its historical baseline. The [workspace source](WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1) reports synthetic process metadata, checks several credential/runtime-override environment variables without printing their values, optionally accesses an owner marker only when explicitly supplied, and has no explicit network, Firebase, database or Android calls. The candidate must not supply an owner-marker path. Static inspection does not prove absence of all inherited credentials, OS/runtime network activity or side effects.
- [WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1](WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1) was read-only hash-checked as `FFAFD793B74F6D83B66CDFF0A4AB02D40978F031C0DD051E96C341E7A6897A89`, matching its historical baseline. It checks the probe hash, restricted SID, process creation time, executable path, exact command-line arguments and actual `ExitCode` after `WaitForExit`, and disposes its process object in `finally`. It does **not** check the parent-child relationship or independently report kernel-handle closure.
- The local `C:\Program Files\PowerShell\7\pwsh.exe` was observed as version `7.6.11.500`, SHA-256 `D654A4B483453F5DDE56C8529100387E3996023DCE1C4B414156FDC0CC44B734`, ordinary file entry. This is a point-in-time local observation, not an independently approved publisher identity. A future authorization must explicitly approve the exact hash and recheck it before use.
- The [historical owner-supervisor readiness report](END_TO_END_OWNER_SUPERVISOR_OFFLINE_READINESS_REPORT.md) records 33 synthetic/mock focused tests and says the real cross-session handoff and process observation were not successfully completed. [Stage A fixture tests](tests/stageADeviceEvidence.test.mjs#L84) exercise mock PID/creation-time/SID mismatches, stale heartbeat and historical cleanup limitations. They do not prove current real cross-account behavior. No tests were rerun in this preparation.

## Independent Completion Feasibility

In principle, an owner-held OS process handle with sufficient rights can wait for that process and read its actual exit code independently of the restricted console. The existing observer attempts this using `Process.GetProcessById`, `Handle`, `WaitForExit` and `ExitCode`. [Microsoft's Process.Handle documentation](https://learn.microsoft.com/en-us/dotnet/api/system.diagnostics.process.handle) warns that obtaining a handle for an attached process can fail for insufficient rights; the current cross-account environment has not been tested. [Process.ExitCode](https://learn.microsoft.com/en-us/dotnet/api/system.diagnostics.process.exitcode) is unavailable before exit or with an invalid handle. Any access denial, premature exit, timeout or inconsistent result must be INCONCLUSIVE/FAIL.

The following candidate plan adds an owner-held restricted-parent process object and a separate child process object, and checks CIM `ParentProcessId`, SID, executable path and creation times before invoking the existing observer. [Win32_Process documentation](https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-process) warns that parent PIDs can be reused; the plan retains the observed parent and child handles and checks creation times. This is still a proposed manual correlation, not an independently tested anti-spoofing protocol. It assumes the trusted owner/OS and does not defend against an administrator or a process able to spoof a parent relationship.

`Process.Dispose()` is documented to release its process resources. The observer uses `finally` to dispose its own process object, but does not emit or independently attest the native `CloseHandle` result. The candidate plan can report that owner-side `Dispose()` calls returned; it cannot yet independently prove kernel closure of every observer-owned handle. If independent handle-closure evidence is mandatory, this is a blocker and the result cannot be PASS without a separately reviewed mechanism.

## Mandatory Preconditions Before Any Execution Request

1. A separate explicit authorization must approve the exact commands, hashes, identities, run limits, timing and no-canary boundary. This proposal is not that authorization.
2. The owner/security authority must establish and document an independently verifiable way to ensure **no network activity by the synthetic child/runtime** and no production credentials available to it. The script's lack of explicit network calls and its limited environment-variable checks are insufficient proof. No network or credential isolation changes are authorized by this proposal. If this condition cannot be established, **STOP / NO-GO**.
3. Confirm an approved method to verify parent-child identity, process-handle closure and interruption handling to the required assurance level. The existing observer lacks parent verification and kernel-close attestation; a merely successful console message is insufficient. If these gaps cannot be accepted for a narrowly scoped feasibility probe without weakening the requested criteria, **STOP / NO-GO** and seek separate implementation authorization.
4. The observer source resides beneath known OneDrive reparse-point ancestors. Hash checks reduce accidental mismatch but do not by themselves eliminate path substitution. The owner must approve and validate a trusted execution path or separately authorize secure staging; this proposal creates no staged copy and changes no ACLs. The staged child path and its parent ACLs must also be revalidated without accessing the retained canary.
5. Keep the existing elevated owner terminal and unelevated restricted terminal available. Enter Windows credentials only directly into Windows; never paste credentials or tokens into Copilot or evidence. The previously observed restricted PID `11328` is historical and must not be assumed current.

## Candidate Operator Checkpoints

**Do not run these commands now.** They are exact proposed commands for review, not an execution authorization. Run one checkpoint at a time only after the mandatory preconditions and a separate explicit authorization are satisfied. Return each output for review before advancing. The commands intentionally do not access the canary, its containing evidence directory, Android, Firebase or a database.

### Checkpoint 1: Restricted Terminal Baseline

Account: `SALUT\TRRehearsal`; no elevation. Keep this PowerShell 7 terminal open. This is read-only except normal OS audit/runtime activity; it does not start the synthetic child. Expected: matching SID, `ElevatedAdministrator: False`, nonsecret parent PID/start time and matching hashes. Stop on any mismatch, reparse point, environment override, missing path or error.

```powershell
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($identity.Name -ine 'SALUT\TRRehearsal' -or $identity.User.Value -ne 'S-1-5-21-2370088039-1672668210-2177582017-1004' -or $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Wrong restricted identity or elevated token.' }
if ($env:USERPROFILE -ine 'C:\Users\TRRehearsal') { throw 'Unexpected restricted profile.' }
foreach ($name in @('GOOGLE_APPLICATION_CREDENTIALS','GOOGLE_OAUTH_ACCESS_TOKEN','REHEARSAL_FIREBASE_ACCESS_TOKEN','FIREBASE_CONFIG','NODE_OPTIONS','NODE_DEBUG','NODE_EXTRA_CA_CERTS')) {
    if (-not [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name,'Process'))) { throw 'Unexpected credential or runtime override; values were not printed.' }
}
$probe = 'C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'
$exe = 'C:\Program Files\PowerShell\7\pwsh.exe'
foreach ($path in @('C:\TarawaRehearsal','C:\TarawaRehearsal\synthetic-probe',$probe,$exe)) {
    $item = Get-Item -LiteralPath $path -Force -ErrorAction Stop
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Unexpected reparse point.' }
}
if ((Get-FileHash -LiteralPath $probe -Algorithm SHA256).Hash -cne 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306') { throw 'Probe hash mismatch.' }
if ((Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash -cne 'D654A4B483453F5DDE56C8529100387E3996023DCE1C4B414156FDC0CC44B734') { throw 'PowerShell executable hash mismatch.' }
$current = [Diagnostics.Process]::GetCurrentProcess()
try { [pscustomobject]@{ Status='RESTRICTED_BASELINE'; Identity=$identity.Name; SID=$identity.User.Value; ElevatedAdministrator=$false; ParentPid=$PID; ParentStartUtc=$current.StartTime.ToUniversalTime().ToString('o') } | Format-List }
finally { $current.Dispose() }
```

### Checkpoint 2: Owner Anchors Parent And Run

Account: elevated `SALUT\tebak`; keep this owner terminal open. Enter only the nonsecret parent PID and UTC timestamp from checkpoint 1. This opens a process handle for the existing restricted terminal but does not start a child. Expected: `OWNER_PARENT_ANCHORED`, same PID/start time and a new UUID. Stop if handle access, CIM identity, hash or time checks fail. The parent handle remains open until checkpoint 4 or the interruption procedure.

```powershell
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($identity.Name -ine 'SALUT\tebak' -or -not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Wrong owner identity or unelevated token.' }
$B2ParentPid = [int](Read-Host 'Restricted parent PID from checkpoint 1')
$B2ParentText = Read-Host 'Restricted parent start UTC from checkpoint 1'
$B2ParentExpected = [DateTimeOffset]::ParseExact($B2ParentText,'o',[Globalization.CultureInfo]::InvariantCulture)
if ($B2ParentExpected.Offset -ne [TimeSpan]::Zero) { throw 'Parent time must be UTC.' }
$observer = 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1'
$probe = 'C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'
$exe = 'C:\Program Files\PowerShell\7\pwsh.exe'
if ((Get-FileHash -LiteralPath $observer -Algorithm SHA256).Hash -cne 'FFAFD793B74F6D83B66CDFF0A4AB02D40978F031C0DD051E96C341E7A6897A89') { throw 'Observer hash mismatch.' }
if ((Get-FileHash -LiteralPath $probe -Algorithm SHA256).Hash -cne 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306') { throw 'Probe hash mismatch.' }
if ((Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash -cne 'D654A4B483453F5DDE56C8529100387E3996023DCE1C4B414156FDC0CC44B734') { throw 'PowerShell executable hash mismatch.' }
$B2Parent = [Diagnostics.Process]::GetProcessById($B2ParentPid)
try {
    [void]$B2Parent.Handle
    $parentCim = Get-CimInstance Win32_Process -Filter "ProcessId=$B2ParentPid" -ErrorAction Stop
    $parentOwner = Invoke-CimMethod -InputObject $parentCim -MethodName GetOwnerSid -ErrorAction Stop
    $B2ParentStart = $B2Parent.StartTime.ToUniversalTime()
    if ($B2Parent.HasExited -or $parentOwner.ReturnValue -ne 0 -or $parentOwner.Sid -cne 'S-1-5-21-2370088039-1672668210-2177582017-1004' -or $parentCim.ExecutablePath -ine $exe -or ($parentCim.CreationDate.ToUniversalTime() - $B2ParentStart).Duration().TotalMilliseconds -gt 1 -or ($B2ParentExpected.UtcDateTime - $B2ParentStart).Duration().TotalMilliseconds -gt 1) { throw 'Restricted parent identity mismatch.' }
    $B2RunId = [guid]::NewGuid().ToString()
    $B2NotBeforeUtc = [DateTimeOffset]::UtcNow.ToString('o')
    [pscustomobject]@{ Status='OWNER_PARENT_ANCHORED'; ParentPid=$B2ParentPid; ParentStartUtc=$B2ParentStart.ToString('o'); RunId=$B2RunId; NotBeforeUtc=$B2NotBeforeUtc } | Format-List
} catch { $B2Parent.Dispose(); throw }
```

### Checkpoint 3: Start One Synthetic Child

Account: same unelevated `SALUT\TRRehearsal` terminal as checkpoint 1. This starts exactly one synthetic PowerShell child and is an **active operation**, not authorized now. Enter the nonsecret owner-generated UUID when prompted. Keep both terminals open and immediately transfer the child PID to the owner; the child is bounded to 60 seconds. If the run ID, terminal PID, identity, hash, path or any environment prerequisite differs, stop without launching. Do not retry after an ambiguous launch.

```powershell
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($identity.Name -ine 'SALUT\TRRehearsal' -or $identity.User.Value -ne 'S-1-5-21-2370088039-1672668210-2177582017-1004' -or $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Wrong restricted identity or elevated token.' }
$B2ParentPid = [int](Read-Host 'Restricted parent PID previously reported at checkpoint 1')
if ($PID -ne $B2ParentPid) { throw 'Restricted terminal PID changed.' }
$B2RunId = Read-Host 'Owner-generated run UUID from checkpoint 2'
if ($B2RunId -cnotmatch '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') { throw 'Invalid run UUID.' }
if ($env:USERPROFILE -ine 'C:\Users\TRRehearsal') { throw 'Unexpected restricted profile.' }
foreach ($name in @('GOOGLE_APPLICATION_CREDENTIALS','GOOGLE_OAUTH_ACCESS_TOKEN','REHEARSAL_FIREBASE_ACCESS_TOKEN','FIREBASE_CONFIG','NODE_OPTIONS','NODE_DEBUG','NODE_EXTRA_CA_CERTS')) {
    if (-not [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name,'Process'))) { throw 'Unexpected credential or runtime override; values were not printed.' }
}
$probe = 'C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'
$exe = 'C:\Program Files\PowerShell\7\pwsh.exe'
foreach ($path in @('C:\TarawaRehearsal','C:\TarawaRehearsal\synthetic-probe',$probe,$exe)) {
    $item = Get-Item -LiteralPath $path -Force -ErrorAction Stop
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Unexpected reparse point.' }
}
if ((Get-FileHash -LiteralPath $probe -Algorithm SHA256).Hash -cne 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306') { throw 'Probe hash mismatch.' }
if ((Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash -cne 'D654A4B483453F5DDE56C8529100387E3996023DCE1C4B414156FDC0CC44B734') { throw 'PowerShell executable hash mismatch.' }
$B2Child = Start-Process -FilePath $exe -ArgumentList @('-NoProfile','-NonInteractive','-File',$probe,'-RunId',$B2RunId,'-ObservationSeconds','60') -PassThru -NoNewWindow -ErrorAction Stop
[pscustomobject]@{ Status='SYNTHETIC_CHILD_STARTED'; RunId=$B2RunId; ParentPid=$PID; ChildPid=$B2Child.Id } | Format-List
```

### Checkpoint 4: Owner Correlation And Exit Observation

Account: same elevated `SALUT\tebak` terminal as checkpoint 2. Enter only the nonsecret child PID. Run immediately while the child is alive and within the observer's five-minute owner boundary; the 60-second child duration means a late observation is INCONCLUSIVE. This opens/holds a child process handle and invokes the existing owner observer. It does not create acceptance evidence or terminate a process. Expected candidate result: `B2_OBSERVED_PENDING_REVIEW`, matching run/parent/child IDs and exit code 0; never label a console record alone PASS.

```powershell
$ErrorActionPreference = 'Stop'
$B2ChildPid = [int](Read-Host 'Synthetic child PID from checkpoint 3')
$B2ObservedChild = $null
$B2Outcome = $null
try {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = [Security.Principal.WindowsPrincipal]::new($identity)
    if ($identity.Name -ine 'SALUT\tebak' -or -not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Wrong owner identity or unelevated token.' }
    if ($null -eq $B2Parent -or $B2Parent.HasExited -or $B2Parent.Id -ne $B2ParentPid) { throw 'Anchored restricted parent unavailable.' }
    if ((Get-FileHash -LiteralPath $observer -Algorithm SHA256).Hash -cne 'FFAFD793B74F6D83B66CDFF0A4AB02D40978F031C0DD051E96C341E7A6897A89') { throw 'Observer hash mismatch.' }
    if ((Get-FileHash -LiteralPath $probe -Algorithm SHA256).Hash -cne 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306') { throw 'Probe hash mismatch.' }
    if ((Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash -cne 'D654A4B483453F5DDE56C8529100387E3996023DCE1C4B414156FDC0CC44B734') { throw 'PowerShell executable hash mismatch.' }
    $B2ObservedChild = [Diagnostics.Process]::GetProcessById($B2ChildPid)
    [void]$B2ObservedChild.Handle
    $childCim = Get-CimInstance Win32_Process -Filter "ProcessId=$B2ChildPid" -ErrorAction Stop
    $childOwner = Invoke-CimMethod -InputObject $childCim -MethodName GetOwnerSid -ErrorAction Stop
    $childStart = $B2ObservedChild.StartTime.ToUniversalTime()
    if ($B2ObservedChild.HasExited -or $childCim.ParentProcessId -ne $B2ParentPid -or $childOwner.ReturnValue -ne 0 -or $childOwner.Sid -cne 'S-1-5-21-2370088039-1672668210-2177582017-1004' -or $childCim.ExecutablePath -ine $exe -or ($childCim.CreationDate.ToUniversalTime() - $childStart).Duration().TotalMilliseconds -gt 1 -or $childStart -lt $B2ParentStart -or $B2Parent.HasExited) { throw 'Child identity or parent relationship mismatch.' }
    $raw = & $observer -ProcessId $B2ChildPid -RunId $B2RunId -NotBeforeUtc $B2NotBeforeUtc -ExpectedProbeSha256 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306' -ProbePath $probe
    $observed = $raw | ConvertFrom-Json -ErrorAction Stop
    if ($observed.mode -cne 'OFFLINE_SYNTHETIC_PROCESS_OBSERVATION_ONLY' -or $observed.runId -cne $B2RunId -or $observed.processId -ne $B2ChildPid -or $observed.ownerSid -cne 'S-1-5-21-2370088039-1672668210-2177582017-1004' -or $observed.exitCode -ne 0 -or $observed.probeSha256 -cne 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306' -or $observed.liveFirebaseAuthorization -ne $false -or -not $B2ObservedChild.HasExited -or $B2ObservedChild.ExitCode -ne 0 -or $B2Parent.HasExited) { throw 'Completion evidence mismatch.' }
    $B2Outcome = [pscustomobject]@{ Status='B2_OBSERVED_PENDING_REVIEW'; RunId=$B2RunId; ParentPid=$B2ParentPid; ChildPid=$B2ChildPid; ChildStartUtc=$childStart.ToString('o'); ExitCode=$observed.exitCode }
} finally {
    if ($null -ne $B2ObservedChild) { $B2ObservedChild.Dispose() }
    if ($null -ne $B2Parent) { $B2Parent.Dispose() }
}
if ($null -eq $B2Outcome) { throw 'No complete observation; INCONCLUSIVE.' }
$B2Outcome | Format-List
```

The observer separately verifies exact arguments and the owner-generated run boundary. The owner wrapper adds a CIM parent-PID/creation-time correlation while holding its own process objects; it is untested and subject to the trust and path limitations above. `Dispose()` completion here is not independent proof of kernel-level closure of every handle. Review of actual closure evidence remains mandatory before any full PASS.

## Stop, Interruption And Cleanup

- Stop before launch on missing isolation proof, wrong identity/elevation, missing/untrusted path, hash mismatch, unexpected environment, changed parent PID/time or denied handle access.
- Stop after launch on wrong child PID/SID/parent/start time/arguments, premature exit, observer timeout, nonzero exit, inaccessible handle, missing output, path mismatch or any unexpected side effect. Do not retry automatically or classify a child console `SUCCEEDED` line as independent completion.
- The child is intended to finish naturally after 60 seconds; the observer waits at most 90 seconds once started. Do not terminate an unverified process. If it persists or ownership is uncertain, stop, record nonsecret details and obtain separate authorization for any intervention.
- The owner wrapper disposes its `Process` objects in `finally`; the observer disposes its own object in `finally`. If interrupted before checkpoint 4, the owner can release only its own retained parent object with `$B2Parent.Dispose()` after confirming the variable refers to that object. Do not terminate either process or delete files. A separate reviewer must assess closure evidence; incomplete or ambiguous closure is INCONCLUSIVE.
- No intentional evidence/canary file is created by the candidate probe. Do not clean up or inspect the retained Stage B1 canary. If unexpected files appear, preserve them and stop; do not delete historical evidence.

## Remaining Limitations And Recommendation

The source contains no explicit network calls, but runtime egress isolation and production-credential inaccessibility are **UNVERIFIED**. Parent-child correlation and cross-account handle/exit access are **UNVERIFIED** on this machine. The existing observer's own handle closure is not independently attested. Hashing a OneDrive-path script does not by itself remove a path-swap race. The commands above are syntactically reviewable proposals, not validated execution evidence.

**NO-GO to request Stage B2 execution authorization at present.** First obtain a reviewed, independently verifiable no-network/credential-isolation plan and resolve the required parent/handle-closure assurance and trusted observer path. If these prerequisites are satisfied, a later, separate authorization may approve one bounded synthetic probe. Stage B1 cleanup stays deferred and incomplete; protected evidence publication, live operations and physical Android testing remain NO-GO.