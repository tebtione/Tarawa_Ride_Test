# End-to-End Owner Supervisor Offline Readiness Report

Date: 2026-12-25

## Recommendation

**CONDITIONAL GO for renewed offline/owner-preflight approval. NO-GO for another timed rehearsal or live execution.**

The supervisor has passed synthetic execution-stage tests. The actual cross-session process launch, JSON transfer and permanent evidence commit have not been performed successfully. Those remain the next separate manual authorization items.

## Hash Verification

| File | SHA-256 |
|---|---|
| `OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1` | `B37DA13605B0F536951A29E72CDB9B9DD9F45CB1EBFDFFF159D35DD1A99FF741` |
| `OWNER_SIDE_SUPERVISOR.ps1` | `56D7CA8ACD92AFD3712193FD35E235D41D1EDB6073C7C9B5E302274CD5723276` |
| `PARSE_OWNER_SUPERVISOR_INPUT.ps1` | `CF1F39C335E44E55496E066109480BC499C47CA685DFAC71D1A587F83EBDB8BE` |
| `WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1` | `FFAFD793B74F6D83B66CDFF0A4AB02D40978F031C0DD051E96C341E7A6897A89` |
| staged synthetic probe | `C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306` |

The staged probe and JSON parser are unchanged. The owner supervisor and test file require renewed owner approval.

## PowerShell Defect Review

- No `[IO.FileSystemRights]` type reference remains in the rehearsal scripts.
- No PowerShell command AST supplies `LiteralPath` more than once.
- The claim, pending and committed existence checks are isolated statements.
- JSON parsing is exact-six-field and fail-closed.
- The owner boundary is owner-generated; restricted timestamps are not accepted as the boundary.
- Evidence inspection is performed only after the owner script returns `COMMITTED`.

## Synthetic Execution Coverage

The following are mocked or synthetic fixtures, not actual restricted-process observations:

- successful owner/child verification;
- incorrect parent identity;
- incorrect child identity;
- parent and child nonzero exit codes;
- stale, invalid and future timestamps;
- invalid JSON, missing fields and extra fields;
- incorrect PID, UUID and staged hash;
- credential-isolation failure;
- cleanup failure;
- duplicate run IDs;
- corrupted evidence;
- interrupted execution;
- crash-left pending evidence;
- timeout and exit-before-observation behavior.

The 33-test focused suite passed. All successful records in mocked tests are synthetic-only and did not create actual evidence.

## Remaining Untested Live Runtime Paths

- Actual Start-Process handoff between owner and restricted terminals.
- Real restricted JSON paste/terminal copy with no transcription errors.
- Real PID/start-time/SID/command-line observation during the 60-second window.
- Real owner-supervisor timeout and process exit under Windows CIM.
- Real NTFS committed evidence directory publication.
- Cross-session restricted negative-write verification after the latest scripts changed.

These untested paths prevent a real timed rehearsal recommendation.

## Residue and State

- Evidence entry count: `0`.
- Pending evidence count: `0`.
- Committed evidence count: `0`.
- Claim count: `0`.
- Stale restricted synthetic probe process: not found.
- `liveFirebaseAuthorization=false`.

## Validation Results

- Relevant focused suite: 33 passed.
- Full suite: 159 tests, 154 passed, 5 skipped, 0 failed.
- `npm run lint`: passed.
- `npm run build`: passed.
- PowerShell syntax validation: passed.
- Real ACL/reparse/evidence preflight: passed.
- Real staged probe hash: passed.

## Skipped Tests

Five tests are intentionally skipped:

1. Isolated Firebase/PostgreSQL migration suite: requires `RUN_ISOLATED_AUTH_TESTS=1` and a separately authorized isolated database.
2. Rehearsal database port 5433 test: requires `RUN_REHEARSAL_AUTH_TESTS=1` and protected rehearsal credentials.
3. Rehearsal passenger provisioning test: requires separately authorized rehearsal database access.
4. Rehearsal existing-account test: requires rehearsal database access.
5. Rehearsal identity-approval test: requires rehearsal database access and separate approval.

They do not invalidate synthetic supervisor readiness, but they remain unexecuted until their separate authorization gates pass.

## Owner Terminal Command

Run elevated under `SALUT\tebak`, PowerShell 7. This command stops on every preflight failure.

```powershell
$ErrorActionPreference = 'Stop'

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($identity.Name -ine 'SALUT\tebak') { throw 'Wrong owner identity.' }
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Elevated privileges required.' }

$supervisor = 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\OWNER_SIDE_SUPERVISOR.ps1'
$parser = 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\PARSE_OWNER_SUPERVISOR_INPUT.ps1'
$probe = 'C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'
$evidence = 'C:\TarawaRehearsal\supervisor-evidence'

foreach ($check in @(
    @{ Path=$supervisor; Hash='56D7CA8ACD92AFD3712193FD35E235D41D1EDB6073C7C9B5E302274CD5723276' },
    @{ Path=$parser; Hash='CF1F39C335E44E55496E066109480BC499C47CA685DFAC71D1A587F83EBDB8BE' },
    @{ Path=$probe; Hash='C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306' }
)) {
    if (-not (Test-Path -LiteralPath $check.Path -PathType Leaf)) { throw "Missing: $($check.Path)" }
    $actual = (Get-FileHash -LiteralPath $check.Path -Algorithm SHA256 -ErrorAction Stop).Hash
    if ($actual -cne $check.Hash) { throw "Hash mismatch: $($check.Path)" }
}

foreach ($path in @('C:\TarawaRehearsal','C:\TarawaRehearsal\synthetic-probe',$evidence)) {
    $item = Get-Item -LiteralPath $path -Force -ErrorAction Stop
    if (-not $item.PSIsContainer) { throw "Not a directory: $path" }
    if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { throw "Reparse point: $path" }
}

$acl = Get-Acl -LiteralPath $evidence -ErrorAction Stop
$entries = @(Get-ChildItem -LiteralPath $evidence -Force -ErrorAction Stop)
if ($acl.Owner -ine 'SALUT\tebak' -or -not $acl.AreAccessRulesProtected -or
    $acl.Access.Count -ne 4 -or $entries.Count -ne 0) {
    throw 'Evidence preflight failed.'
}

$TARAWA_OWNER_NOT_BEFORE = [DateTime]::UtcNow.ToString('o')

[pscustomobject]@{
    Status = 'OWNER_PREFLIGHT_PASS'
    OwnerNotBeforeUtc = $TARAWA_OWNER_NOT_BEFORE
    liveFirebaseAuthorization = $false
} | ConvertTo-Json -Compress
```

## Restricted Terminal Command

Run separately as `SALUT\TRRehearsal`, PowerShell 7:

```powershell
$ErrorActionPreference = 'Stop'

if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal') { throw 'Wrong restricted identity.' }
if ($env:USERPROFILE -ine 'C:\Users\TRRehearsal') { throw 'Wrong restricted profile.' }

$probe = 'C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'
$approvedHash = 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306'
if ((Get-FileHash -LiteralPath $probe -Algorithm SHA256 -ErrorAction Stop).Hash -cne $approvedHash) {
    throw 'Probe hash mismatch.'
}

$runId = [guid]::NewGuid().ToString()
$child = Start-Process `
    -FilePath 'C:\Program Files\PowerShell\7\pwsh.exe' `
    -ArgumentList @('-NoProfile','-NonInteractive','-File',$probe,'-RunId',$runId,'-ObservationSeconds','60') `
    -PassThru -NoNewWindow

[ordered]@{
    Status = 'RESTRICTED_PROBE_STARTED'
    Identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    ProcessId = $child.Id
    RunId = $runId
    StagedHash = $approvedHash
    liveFirebaseAuthorization = $false
} | ConvertTo-Json -Compress
```

Transfer only this JSON line to the owner terminal.

## Owner JSON and Supervisor Command

```powershell
$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($TARAWA_OWNER_NOT_BEFORE)) { throw 'Owner preflight was not completed.' }

$handoff = Read-Host 'Paste the single RESTRICTED_PROBE_STARTED JSON line'
if ($handoff -match '^[<>]' -or [string]::IsNullOrWhiteSpace($handoff)) {
    throw 'Invalid JSON handoff.'
}

$validated = & 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\PARSE_OWNER_SUPERVISOR_INPUT.ps1' `
    -JsonInput $handoff
$result = $validated | ConvertFrom-Json -ErrorAction Stop

& 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\OWNER_SIDE_SUPERVISOR.ps1' `
    -ProcessId ([int]$result.ProcessId) `
    -RunId $result.RunId `
    -NotBeforeUtc $TARAWA_OWNER_NOT_BEFORE `
    -ExpectedProbeSha256 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306' `
    -ProbePath 'C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1' `
    -EvidenceDirectory 'C:\TarawaRehearsal\supervisor-evidence' `
    -TimeoutSeconds 90
```

Evidence inspection is allowed only after `status=COMMITTED`:

```powershell
$evidencePath = Read-Host 'Paste the actual evidencePath returned by the supervisor'
if ($evidencePath -notmatch '^C:\\TarawaRehearsal\\supervisor-evidence\\[0-9a-f-]{36}\.committed\\evidence\.json$') {
    throw 'Invalid evidence path.'
}
Get-Item -LiteralPath $evidencePath -Force -ErrorAction Stop
Get-Content -LiteralPath $evidencePath -Raw -ErrorAction Stop
```

## Final Recommendation

**CONDITIONAL GO for owner preflight and offline testing.**

**NO-GO for another timed rehearsal until separate explicit real-process execution approval is given.**

The actual cross-session PID/SID/exit/evidence path remains unverified after the latest unsuccessful attempt.
