# PowerShell .NET Type-Resolution Preflight Report

Date: 2026-12-25

## Status

**GO for staged ACL verification and offline rehearsal preparation. NO-GO for live Firebase or another timed rehearsal execution.**

The invalid `[IO.FileSystemRights]` type is removed from the rehearsal scripts. Runtime resolution, syntax parsing and the actual ACL checks now pass.

## Corrected Files

- `OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1`
- `OWNER_SIDE_SUPERVISOR.ps1`
- `tests/windowsRestrictedRehearsal.unit.test.mjs`

## Protected Backups

Original scripts are preserved at:

```text
protected-backups\2026-12-25-types-resolution\OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1.original
protected-backups\2026-12-25-types-resolution\OWNER_SIDE_SUPERVISOR.ps1.original
```

Both backup copies exactly match their original SHA-256 values.

## Hashes

| File | Original | Corrected |
|---|---|---|
| `OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1` | `1DEC346219BBEDD630E394848F4085EFA5BEAD6ED315A74A22A1D625514677AF` | `B37DA13605B0F536951A29E72CDB9B9DD9F45CB1EBFDFFF159D35DD1A99FF741` |
| `OWNER_SIDE_SUPERVISOR.ps1` | `6CFDADD76D9D3FBA071AD113F46EB3981AA8024777F37EBF31CB7A5AF3E0022A` | `CB5D6078822AC50AA1B76B5BAEA7FAC399D6CDB6E0949F81EFB6752A24A85982` |
| `tests/windowsRestrictedRehearsal.unit.test.mjs` | previous value | `09D84675880457E108BDA586C2E0EA4E69DB548A3C80CDE747C0F132AFF46FF9` |

Unchanged dependent artifacts:

- staged synthetic probe: `C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306`

## Type Correction

All `[IO.FileSystemRights]` occurrences were replaced with:

```powershell
[System.Security.AccessControl.FileSystemRights]
```

No `[IO.FileSystemRights]` occurrence remains in the PowerShell scripts.

Other `.NET` file types remain valid, including:

- `[System.IO.FileAttributes]`
- `[System.IO.FileMode]`
- `[System.IO.FileAccess]`
- `[System.IO.FileShare]`
- `[System.Security.AccessControl.AccessControlType]`
- `[System.Security.Principal.SecurityIdentifier]`

## Runtime Validation

Verified in Windows PowerShell 7.6.11:

- `ReadAndExecute` resolved.
- `Synchronize` resolved.
- `WriteData` resolved.
- `CreateFiles` resolved.
- PowerShell syntax parsing passed for all related rehearsal scripts.
- Real evidence/staging ACL and reparse checks passed.
- Evidence directory remains owner `SALUT\tebak`, protected, non-reparse and empty.
- Staging remains separately protected and the restricted probe hash remains unchanged.
- `liveFirebaseAuthorization=false` remained enforced.

## Test Results

- 15 executable PowerShell/owner/process tests passed.
- Full suite: 158 tests, 153 passed, 5 skipped, 0 failed.
- `npm run lint`: passed.
- `npm run build`: passed.
- Build warning: existing large JavaScript chunk sizes only.

## Hash Approvals Renewed

The following approvals require renewal because script content changed:

- `OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1` approval.
- `OWNER_SIDE_SUPERVISOR.ps1` approval.
- `tests/windowsRestrictedRehearsal.unit.test.mjs` is test metadata only, but its hash should be renewed in operator evidence.

Do not renew or bypass the staged-probe hash. The staged probe itself did not change.

## Owner Preflight Command

Run elevated as `SALUT\tebak`, PowerShell 7:

```powershell
& {
    $ErrorActionPreference = 'Stop'

    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = [Security.Principal.WindowsPrincipal]::new($identity)
    if ($identity.Name -ine 'SALUT\tebak') { throw 'Wrong owner identity.' }
    if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw 'Elevated Administrator privileges required.'
    }

    $paths = @(
        'C:\TarawaRehearsal',
        'C:\TarawaRehearsal\synthetic-probe',
        'C:\TarawaRehearsal\supervisor-evidence'
    )
    foreach ($path in $paths) {
        $item = Get-Item -LiteralPath $path -Force -ErrorAction Stop
        if (-not $item.PSIsContainer) { throw "Not a directory: $path" }
        if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw "Reparse point: $path"
        }
    }

    $probe = 'C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'
    $approvedProbeHash = 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306'
    $probeHash = (Get-FileHash -LiteralPath $probe -Algorithm SHA256 -ErrorAction Stop).Hash
    if ($probeHash -cne $approvedProbeHash) { throw 'Staged probe hash mismatch.' }

    $stagingAcl = Get-Acl -LiteralPath 'C:\TarawaRehearsal\synthetic-probe' -ErrorAction Stop
    $probeAcl = Get-Acl -LiteralPath $probe -ErrorAction Stop
    $evidenceAcl = Get-Acl -LiteralPath 'C:\TarawaRehearsal\supervisor-evidence' -ErrorAction Stop
    $evidenceEntries = @(Get-ChildItem -LiteralPath 'C:\TarawaRehearsal\supervisor-evidence' -Force -ErrorAction Stop)

    if ($stagingAcl.Owner -ine 'SALUT\tebak' -or $probeAcl.Owner -ine 'SALUT\tebak') {
        throw 'Staging owner mismatch.'
    }
    if (-not $stagingAcl.AreAccessRulesProtected -or -not $probeAcl.AreAccessRulesProtected) {
        throw 'Staging inheritance protection failed.'
    }
    if ($evidenceAcl.Owner -ine 'SALUT\tebak' -or
        -not $evidenceAcl.AreAccessRulesProtected -or
        $evidenceAcl.Access.Count -ne 4 -or $evidenceEntries.Count -ne 0) {
        throw 'Evidence ACL preflight failed.'
    }

    [pscustomobject]@{
        Status = 'OWNER_TYPE_PREFLIGHT_PASS'
        Elevated = $true
        StagedProbeHash = $probeHash
        EvidencePreserved = $true
        EvidenceEntryCount = $evidenceEntries.Count
        liveFirebaseAuthorization = $false
    } | ConvertTo-Json -Compress
}
```

## Restricted Preflight Command

Run as `SALUT\TRRehearsal`, PowerShell 7:

```powershell
& {
    $ErrorActionPreference = 'Stop'

    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    if ($identity.Name -ine 'SALUT\TRRehearsal') { throw 'Wrong restricted identity.' }
    if ($env:USERPROFILE -ine 'C:\Users\TRRehearsal') { throw 'Wrong restricted profile.' }

    $probe = 'C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'
    $approvedHash = 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306'

    if (-not (Test-Path -LiteralPath $probe -PathType Leaf)) { throw 'Staged probe missing.' }
    $hash = (Get-FileHash -LiteralPath $probe -Algorithm SHA256 -ErrorAction Stop).Hash
    if ($hash -cne $approvedHash) { throw 'Staged probe hash mismatch.' }

    $writeTarget = 'C:\TarawaRehearsal\synthetic-probe\write-denied-test.tmp'
    $succeeded = $false
    try {
        $handle = [System.IO.File]::Open($writeTarget, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
        $handle.Dispose()
        $succeeded = $true
    }
    catch [System.UnauthorizedAccessException] {
        $succeeded = $false
    }
    catch {
        throw 'Staging write test inconclusive.'
    }

    if ($succeeded) {
        Remove-Item -LiteralPath $writeTarget -Force -ErrorAction SilentlyContinue
        throw 'Unexpected staging write succeeded.'
    }

    [pscustomobject]@{
        Status = 'RESTRICTED_TYPE_PREFLIGHT_PASS'
        Identity = $identity.Name
        StagedProbeHash = $hash
        StagingWriteDenied = $true
        liveFirebaseAuthorization = $false
    } | ConvertTo-Json -Compress
}
```

## GO/NO-GO

- GO: owner and restricted preflight commands, staged ACL verification and synthetic rehearsal preparation after renewed approval.
- NO-GO: timed probe, owner supervisor, live Firebase, credential access or database operations.

No staged probe or evidence ACL was changed during this correction.
