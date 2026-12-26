# Owner-Side Supervisor Corrected Readiness Report

Date: 2026-12-25

## Status

**NO-GO for another manual synthetic execution.**

The prior attempt is failed/inconclusive. It did not create evidence and no stale synthetic process was found. Offline staged-probe support is implemented and tested, but the staged script has not been created or approved.

`liveFirebaseAuthorization=false` remains enforced. No credential, Firebase, database or payment operation was performed.

## Prior Attempt Diagnosis

1. The evidence directory is deliberately non-readable for `SALUT\TRRehearsal`. Its enumeration check was therefore incorrectly placed in the restricted terminal.
2. The restricted account could not execute the script from the owner OneDrive/profile path. The path must not be made accessible by weakening OneDrive or profile permissions.
3. Literal placeholders were treated as values instead of interactive inputs.
4. The restricted negative-access block compared a literal string to itself and did not validate the actual captured result.
5. Evidence inspection was attempted from the restricted or with a placeholder path. Evidence must be owner-inspected after a real `.committed` result.

## Stale-State Check

Read-only checks found:

- No evidence claim, pending, committed or marker entry.
- The evidence directory remains ordinary and is not a reparse point.
- No synthetic probe process was found.
- The original probe exists and its hash is unchanged.
- The probe hash remains `C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306`.

## Staged-Probe Correction

A staged copy is proposed at:

```text
C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1
```

This staging location keeps the probe outside the owner profile and outside the authoritative evidence directory.

Approved staging ACL:

- owner `SALUT\tebak`: FullControl
- Administrators: FullControl
- SYSTEM: FullControl
- `SALUT\TRRehearsal`: read and execute only
- no restricted write, modify or delete rule
- inheritance protected and no broad Users/Everyone rule

The evidence directory ACL must remain unchanged.

## Implementation Change

The owner supervisor and process observer now accept an optional `ProbePath` parameter restricted to:

- the original workspace probe; or
- `C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1`.

The process command line must still exactly match the probe path, run ID and observation value. Arbitrary script paths are rejected by parameter validation.

## Modified Files

- `OWNER_SIDE_SUPERVISOR.ps1`
- `WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1`
- `tests/windowsRestrictedRehearsal.unit.test.mjs`

## SHA-256 Hashes

| File | SHA-256 |
|---|---|
| `OWNER_SIDE_SUPERVISOR.ps1` | `F412FB1961D47ECD8DECCCE73040BAC9460B21048447237DE7D8BD44F71072E2` |
| `WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1` | `FFAFD793B74F6D83B66CDFF0A4AB02D40978F031C0DD051E96C341E7A6897A89` |
| `MANUAL_TRREHEARSAL_PIPE_CHECK.ps1` | `1C6607B98C8197FD392879D42AD21BD9C51444A46570F9D2EC3655556F480BA1` |
| `WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1` | `C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306` |
| `tests/windowsRestrictedRehearsal.unit.test.mjs` | `E195D3463E74890DB6D733447E3E790E2D408D206E761F8507F4C3B96A28C958` |

## Offline Validation

- PowerShell parse: supervisor and observer passed.
- Focused staged-probe/supervisor/launcher suite: 28 passed.
- Full suite: 154 tests, 149 passed, 5 skipped, 0 failed.
- `npm run lint`: passed.
- `npm run build`: passed.

## Privileged Staging Approval Required

Do not perform these commands until separately approved.

### Administrator staged-probe preparation

```powershell
$SourceProbe = 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'
$StagingDirectory = 'C:\TarawaRehearsal\synthetic-probe'
$StagedProbe = Join-Path $StagingDirectory 'WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'
$ApprovedHash = 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306'

if (-not (Test-Path -LiteralPath $SourceProbe -PathType Leaf)) { throw 'Source probe missing.' }
if ((Get-FileHash -LiteralPath $SourceProbe -Algorithm SHA256).Hash -cne $ApprovedHash) { throw 'Source probe hash mismatch.' }
if (Test-Path -LiteralPath $StagingDirectory) { throw 'Staging directory unexpectedly exists.' }

New-Item -ItemType Directory -Path $StagingDirectory -Force
Copy-Item -LiteralPath $SourceProbe -Destination $StagedProbe -Force

if ((Get-FileHash -LiteralPath $StagedProbe -Algorithm SHA256).Hash -cne $ApprovedHash) { throw 'Staged probe hash mismatch.' }

$acl = Get-Acl -LiteralPath $StagingDirectory
$acl.SetAccessRuleProtection($true, $false)
$inherit = [Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit
$propagate = [Security.AccessControl.PropagationFlags]::None

$owner = ([Security.Principal.NTAccount]::new('SALUT\tebak')).Translate([Security.Principal.SecurityIdentifier])
$restricted = ([Security.Principal.NTAccount]::new('SALUT\TRRehearsal')).Translate([Security.Principal.SecurityIdentifier])
$administrators = ([Security.Principal.NTAccount]::new('BUILTIN\Administrators')).Translate([Security.Principal.SecurityIdentifier])
$system = ([Security.Principal.NTAccount]::new('NT AUTHORITY\SYSTEM')).Translate([Security.Principal.SecurityIdentifier])

$acl.SetOwner($owner)
$acl.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new($owner, [Security.AccessControl.FileSystemRights]::FullControl, $inherit, $propagate, [Security.AccessControl.AccessControlType]::Allow))
$acl.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new($administrators, [Security.AccessControl.FileSystemRights]::FullControl, $inherit, $propagate, [Security.AccessControl.AccessControlType]::Allow))
$acl.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new($system, [Security.AccessControl.FileSystemRights]::FullControl, $inherit, $propagate, [Security.AccessControl.AccessControlType]::Allow))
$readExecute = [Security.AccessControl.FileSystemRights]::ReadAndExecute -bor [Security.AccessControl.FileSystemRights]::Read
$acl.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new($restricted, $readExecute, $inherit, $propagate, [Security.AccessControl.AccessControlType]::Allow))
Set-Acl -LiteralPath $StagingDirectory -AclObject $acl

$probeAcl = Get-Acl -LiteralPath $StagedProbe
$probeAcl.SetAccessRuleProtection($true, $false)
$probeAcl.SetOwner($owner)
$probeAcl.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new($owner, [Security.AccessControl.FileSystemRights]::FullControl, [Security.AccessControl.InheritanceFlags]::None, [Security.AccessControl.PropagationFlags]::None, [Security.AccessControl.AccessControlType]::Allow))
$probeAcl.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new($administrators, [Security.AccessControl.FileSystemRights]::FullControl, [Security.AccessControl.InheritanceFlags]::None, [Security.AccessControl.PropagationFlags]::None, [Security.AccessControl.AccessControlType]::Allow))
$probeAcl.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new($system, [Security.AccessControl.FileSystemRights]::FullControl, [Security.AccessControl.InheritanceFlags]::None, [Security.AccessControl.PropagationFlags]::None, [Security.AccessControl.AccessControlType]::Allow))
$probeAcl.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new($restricted, [Security.AccessControl.FileSystemRights]::ReadAndExecute -bor [Security.AccessControl.FileSystemRights]::Read, [Security.AccessControl.InheritanceFlags]::None, [Security.AccessControl.PropagationFlags]::None, [Security.AccessControl.AccessControlType]::Allow))
Set-Acl -LiteralPath $StagedProbe -AclObject $probeAcl

[pscustomobject]@{
    StagedProbe = $StagedProbe
    SHA256 = (Get-FileHash -LiteralPath $StagedProbe -Algorithm SHA256).Hash
    DirectoryProtected = (Get-Acl -LiteralPath $StagingDirectory).AreAccessRulesProtected
    liveFirebaseAuthorization = $false
} | ConvertTo-Json -Compress
```

Stop if staging exists unexpectedly, source/staged hashes differ, ACL mapping fails or restricted write is possible.

## Restricted Access Verification

Run only after staging approval and provisioning:

```powershell
if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal') { throw 'Wrong restricted identity.' }
if ($env:USERPROFILE -ine 'C:\Users\TRRehearsal') { throw 'Wrong restricted profile.' }

$Probe = 'C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'
try {
    $bytes = [IO.File]::ReadAllBytes($Probe)
    $hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToUpperInvariant()
    if ($hash -cne 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306') { throw 'Staged hash mismatch.' }
    'STAGED_PROBE_READ_AND_HASH_PASS'
} catch [UnauthorizedAccessException] {
    throw 'Staged probe access denied.'
} catch [IO.IOException] {
    throw 'Staged probe read failed.'
}

try {
    $writeProbe = 'C:\TarawaRehearsal\synthetic-probe\write-denied-test.tmp'
    $handle = [IO.File]::Open($writeProbe, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    $handle.Dispose()
    Remove-Item -LiteralPath $writeProbe -Force
    throw 'Unexpected staging-directory write succeeded.'
} catch [UnauthorizedAccessException] {
    'STAGING_WRITE_DENIED'
} catch [IO.IOException] {
    throw 'Staging write test inconclusive.'
}
```

## Corrected Interactive Execution Inputs

No literal placeholders may be used.

Restricted terminal:

```powershell
$answer = Read-Host 'Paste the evidence run ID from this terminal only if preflight passes'
if ($answer -match '^[<>]') { throw 'Placeholder input is prohibited.' }

$runId = [guid]::NewGuid().ToString()
$notBefore = [DateTime]::UtcNow.ToString('o')
$probe = 'C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'

$child = Start-Process -FilePath 'C:\Program Files\PowerShell\7\pwsh.exe' `
    -ArgumentList @('-NoProfile','-NonInteractive','-File',$probe,'-RunId',$runId,'-ObservationSeconds','60') `
    -PassThru -NoNewWindow

[pscustomobject]@{
    runId = $runId
    processId = $child.Id
    notBeforeUtc = $notBefore
    identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    liveFirebaseAuthorization = $false
} | ConvertTo-Json -Compress
```

Owner terminal:

```powershell
$ProcessId = Read-Host 'Enter the actual observed process ID'
$RunId = Read-Host 'Enter the actual UUID run ID'
$NotBeforeUtc = Read-Host 'Enter the actual UTC o-format start boundary'

if ($ProcessId -notmatch '^\d+$') { throw 'Invalid process ID.' }
if ($RunId -notmatch '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') { throw 'Invalid run ID.' }

& 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\OWNER_SIDE_SUPERVISOR.ps1' `
    -ProcessId ([int]$ProcessId) `
    -RunId $RunId `
    -NotBeforeUtc $NotBeforeUtc `
    -ExpectedProbeSha256 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306' `
    -ProbePath 'C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1' `
    -EvidenceDirectory 'C:\TarawaRehearsal\supervisor-evidence' `
    -TimeoutSeconds 90
```

The probe path is intentionally spelled exactly as the staged file name.

Owner evidence inspection occurs only after the supervisor returns `status=COMMITTED`:

```powershell
$EvidencePath = Read-Host 'Paste the exact evidencePath returned by the supervisor'
if ($EvidencePath -notmatch '^C:\\TarawaRehearsal\\supervisor-evidence\\[0-9a-f-]{36}\.committed\\evidence\.json$') {
    throw 'Evidence path is invalid or outside the authoritative directory.'
}
Get-Item -LiteralPath $EvidencePath -Force
Get-Content -LiteralPath $EvidencePath -Raw
```

## Required Stop Conditions

- staging directory already exists unexpectedly;
- staged or source hash differs;
- staging ACL grants restricted write access;
- evidence directory gains entries;
- restricted script access fails;
- literal placeholder characters are entered;
- process ID/run ID/timestamp validation fails;
- wrong identity, SID, executable or command line;
- process timeout or nonzero exit;
- evidence remains pending, duplicate or checksum-invalid.

No staging or execution will occur without separate approval.
