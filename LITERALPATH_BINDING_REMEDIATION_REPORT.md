# LiteralPath Binding Remediation Report

Date: 2026-12-25

## Status

**NO-GO for another timed rehearsal. GO for renewed owner hash approval and final offline verification.**

The parameter-binding defect was corrected and runtime-tested. No restricted process or evidence record remains.

## Root Cause

The owner supervisor used a compound expression that repeated `Test-Path -LiteralPath` calls on one command line:

```powershell
Test-Path -LiteralPath $claimPath -or Test-Path -LiteralPath $pendingPath -or Test-Path -LiteralPath $committedPath
```

PowerShell AST and runtime review identified this as ambiguous and unsafe for parameter binding. The checks are now separate statements, each using exactly one `LiteralPath` parameter.

## Backup

Original supervisor backup:

```text
protected-backups\2026-12-25-literalpath-binding\OWNER_SIDE_SUPERVISOR.ps1.original
```

Backup and original hashes both:

```text
CB5D6078822AC50AA1B76B5BAEA7FAC399D6CDB6E0949F81EFB6752A24A85982
```

## Changes

- Split claim/pending/committed `Test-Path` checks into separate statements.
- Added `-PathType Any` or `-PathType Container` explicitly.
- Preserved all run-ID duplicate checks.
- Preserved staged-ACL validation.
- Preserved evidence and process fail-closed behavior.
- Added executable Node/PowerShell regression coverage.

## Hashes

| File | Original | Updated |
|---|---|---|
| `OWNER_SIDE_SUPERVISOR.ps1` | `CB5D6078822AC50AA1B76B5BAEA7FAC399D6CDB6E0949F81EFB6752A24A85982` | `56D7CA8ACD92AFD3712193FD35E235D41D1EDB6073C7C9B5E302274CD5723276` |
| `tests/windowsRestrictedRehearsal.unit.test.mjs` | previous | `5C77EFF9EF4A44894FD3D41B67A677D255067288DF45C97FC1C1E5F92143F4EF` |
| `PARSE_OWNER_SUPERVISOR_INPUT.ps1` | unchanged | `CF1F39C335E44E55496E066109480BC499C47CA685DFAC71D1A587F83EBDB8BE` |
| staged synthetic probe | unchanged | `C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306` |

## Approval Renewal

Renewed approval is required for:

- `OWNER_SIDE_SUPERVISOR.ps1`: `56D7CA8ACD92AFD3712193FD35E235D41D1EDB6073C7C9B5E302274CD5723276`
- `tests/windowsRestrictedRehearsal.unit.test.mjs`: `5C77EFF9EF4A44894FD3D41B67A677D255067288DF45C97FC1C1E5F92143F4EF`

The staged probe and JSON parser hashes do not change.

## Runtime Validation

- No duplicate `LiteralPath` AST remains across project PowerShell scripts.
- Separate real-PowerShell `Test-Path -LiteralPath` checks passed.
- 33 relevant tests passed.
- Full suite: 159 tests, 154 passed, 5 skipped, 0 failed.
- PowerShell syntax validation passed.
- `npm run lint`: passed.
- `npm run build`: passed.

## Residue Check

- Evidence entry count: `0`.
- Claim count: `0`.
- Pending count: `0`.
- Committed count: `0`.
- No stale restricted synthetic probe process was found.

## Consolidated Prelaunch Procedure

### Owner terminal

1. Run elevated as `SALUT\tebak`.
2. Validate the owner supervisor hash against the new approved hash.
3. Validate the staged probe and parser hashes.
4. Validate evidence and staging directories and ACLs.
5. Establish one fresh UTC boundary in a local variable.
6. Stop if any check fails.

### Restricted terminal

1. Run as `SALUT\TRRehearsal`.
2. Validate the staged probe hash.
3. Generate a new UUID.
4. Start the 60-second synthetic probe.
5. Return exactly one JSON object with the six approved fields.

### Owner JSON and supervisor

1. Paste only the JSON line.
2. Run `PARSE_OWNER_SUPERVISOR_INPUT.ps1`.
3. Confirm `RESTRICTED_PROBE_STARTED`, restricted identity, PID, UUID, probe hash and `liveFirebaseAuthorization=false`.
4. Pass the owner UTC boundary, not a restricted timestamp, to the owner supervisor.
5. Run the supervisor only while the 60-second process remains running.

### Evidence inspection

1. Continue only after `status=COMMITTED`.
2. Read the exact returned `evidencePath` value.
3. Never use a placeholder path or inspect evidence after a failed or inconclusive supervisor result.

## Exact Owner Preparation Command

Run elevated as `SALUT\tebak`, PowerShell 7:

```powershell
$ErrorActionPreference = 'Stop'

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($identity.Name -ine 'SALUT\tebak') { throw 'Wrong owner identity.' }
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Elevation required.' }

$approved = @{
  Supervisor = '56D7CA8ACD92AFD3712193FD35E235D41D1EDB6073C7C9B5E302274CD5723276'
  Parser = 'CF1F39C335E44E55496E066109480BC499C47CA685DFAC71D1A587F83EBDB8BE'
  Probe = 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306'
}

$supervisor = 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\OWNER_SIDE_SUPERVISOR.ps1'
$parser = 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\PARSE_OWNER_SUPERVISOR_INPUT.ps1'
$probe = 'C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'
$evidence = 'C:\TarawaRehearsal\supervisor-evidence'

foreach ($check in @(
  @{ Path=$supervisor; Hash=$approved.Supervisor },
  @{ Path=$parser; Hash=$approved.Parser },
  @{ Path=$probe; Hash=$approved.Probe }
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
if ($acl.Owner -ine 'SALUT\tebak' -or -not $acl.AreAccessRulesProtected -or $acl.Access.Count -ne 4 -or $entries.Count -ne 0) {
  throw 'Evidence preflight failed.'
}

$TARAWA_OWNER_NOT_BEFORE = [DateTime]::UtcNow.ToString('o')
[pscustomobject]@{ Status='OWNER_PREFLIGHT_PASS'; OwnerNotBeforeUtc=$TARAWA_OWNER_NOT_BEFORE; liveFirebaseAuthorization=$false } | ConvertTo-Json -Compress
```

## Exact Restricted Launch Command

Run as `SALUT\TRRehearsal`, PowerShell 7:

```powershell
$ErrorActionPreference = 'Stop'

if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal') { throw 'Wrong restricted identity.' }
if ($env:USERPROFILE -ine 'C:\Users\TRRehearsal') { throw 'Wrong restricted profile.' }

$probe = 'C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'
$hash = 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306'
if ((Get-FileHash -LiteralPath $probe -Algorithm SHA256 -ErrorAction Stop).Hash -cne $hash) { throw 'Probe hash mismatch.' }

$runId = [guid]::NewGuid().ToString()
$child = Start-Process -FilePath 'C:\Program Files\PowerShell\7\pwsh.exe' `
  -ArgumentList @('-NoProfile','-NonInteractive','-File',$probe,'-RunId',$runId,'-ObservationSeconds','60') `
  -PassThru -NoNewWindow

[ordered]@{
  Status='RESTRICTED_PROBE_STARTED'
  Identity=[Security.Principal.WindowsIdentity]::GetCurrent().Name
  ProcessId=$child.Id
  RunId=$runId
  StagedHash=$hash
  liveFirebaseAuthorization=$false
} | ConvertTo-Json -Compress
```

## Exact Owner JSON and Supervisor Command

Copy only the returned JSON line and paste it here:

```powershell
$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($TARAWA_OWNER_NOT_BEFORE)) { throw 'Owner preflight was not completed.' }

$handoff = Read-Host 'Paste the single RESTRICTED_PROBE_STARTED JSON line'
if ($handoff -match '^[<>]' -or [string]::IsNullOrWhiteSpace($handoff)) { throw 'Invalid JSON handoff.' }

$validated = & 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\PARSE_OWNER_SUPERVISOR_INPUT.ps1' -JsonInput $handoff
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

## Evidence Inspection

Continue only after `status=COMMITTED`:

```powershell
$evidencePath = Read-Host 'Paste the exact evidencePath returned by the supervisor'
if ($evidencePath -notmatch '^C:\\TarawaRehearsal\\supervisor-evidence\\[0-9a-f-]{36}\.committed\\evidence\.json$') {
  throw 'Invalid evidence path.'
}
Get-Item -LiteralPath $evidencePath -Force -ErrorAction Stop
Get-Content -LiteralPath $evidencePath -Raw -ErrorAction Stop
```

## Remaining Blockers

- Renewed owner approval for the updated supervisor and test hashes.
- One separate explicit authorization for the next timed synthetic execution.
- No live credential, Firebase, database or payment authorization.
