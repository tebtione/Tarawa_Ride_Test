# Android Synthetic ACL Effective-Access Probe Report

## Status

**SPECIFIC RESTRICTED WRITE-OPEN DENIAL AND POST-PROBE INTEGRITY PASS, OPERATOR-REPORTED; CLEANUP INCONCLUSIVE.** The operator reports one access-denied write-open attempt with zero bytes written, followed by matching post-probe integrity and ACL checks. Screenshots were visually reviewed by the operator and were not independently inspected by the assistant. The canary remains in place because a reviewed handle-bound deletion mechanism has not been established. This is not complete NTFS security acceptance.

## Reference Verification

- [Windows security verification report](ANDROID_OPERATOR_ASSISTED_WINDOWS_SECURITY_VERIFICATION_REPORT.md) SHA-256 `38A6939D6B115AD075001E730F8ED0D72961C9F6FE7998EA1175AFD086824750`, matched.
- [Architectural blocker resolution plan](ANDROID_EVIDENCE_ARCHITECTURAL_BLOCKER_RESOLUTION_PLAN.md) SHA-256 `6F432189C98A94FC1CDA58817650E560998E01277BE4D9D3AE94EBB679185321`, matched.
- Historical offline baseline: 382 passed, 0 failed, 6 skipped. The supplied 360 passed, 0 failed, 0 skipped integrated rehearsal baseline was not rerun or independently verified in this session.

## Canary And Authorized Scope

The single selected run ID is `2f9505c6-0cef-4c4c-b52b-a462d25afcb0`. The exact approved canary path is `C:\TarawaRehearsal\supervisor-evidence\synthetic-acl-canary-2f9505c6-0cef-4c4c-b52b-a462d25afcb0.txt`. The operator reported `CANARY_ABSENT` at checkpoint 1 and subsequently reported that exactly this canary was created. It remains in place. Do not select or create another canary under this run.

The authorized active operation is one elevated-owner canary creation, one restricted open-existing/write-access attempt without writing bytes, owner integrity verification and removal only after exact path, file identity, expected content and SHA-256 are verified. The operator reports canary creation, the single restricted attempt and post-probe verification; cleanup has not occurred. Missing, mismatched or ambiguous evidence requires stopping; a successful restricted write-open is FAIL even if no bytes are written. A denied open can occur at an ancestor and cannot establish complete NTFS security.

## Operator Checkpoint 1: Owner Read-Only Preflight

**PASS, operator-reported.** The operator reports `SALUT\tebak`, SID `S-1-5-21-2370088039-1672668210-2177582017-1001`, `ElevatedAdministrator: True`, healthy NTFS, three existing ordinary directories with no reparse flags, ACL output matching the previous verification, `CANARY_ABSENT`, and no command errors. The complete output was visually reviewed by the operator through four screenshots; the assistant did not independently inspect them. The operator reports that no canary, ACL, ownership, account, privilege or filesystem content was changed and no physical Android operations occurred.

```powershell
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($identity.Name -ine 'SALUT\tebak' -or $identity.User.Value -ne 'S-1-5-21-2370088039-1672668210-2177582017-1001' -or -not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Wrong owner identity or unelevated token.' }
$volume = Get-Volume -DriveLetter C -ErrorAction Stop
if ($volume.FileSystem -ne 'NTFS' -or $volume.HealthStatus -ne 'Healthy') { throw 'Unexpected volume state.' }
[pscustomobject]@{ Identity=$identity.Name; SID=$identity.User.Value; ElevatedAdministrator=$true; FileSystem=$volume.FileSystem; HealthStatus=$volume.HealthStatus } | Format-List
foreach ($path in @('C:\','C:\TarawaRehearsal','C:\TarawaRehearsal\supervisor-evidence')) {
    $item = Get-Item -LiteralPath $path -Force -ErrorAction Stop
    if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Not an ordinary directory: $path" }
    $acl = Get-Acl -LiteralPath $path -ErrorAction Stop
    [pscustomobject]@{ Path=$path; IsDirectory=$item.PSIsContainer; ReparsePoint=$false; Owner=$acl.Owner; InheritanceProtected=$acl.AreAccessRulesProtected } | Format-List
    $acl.Access | Select-Object IdentityReference,AccessControlType,FileSystemRights,IsInherited,InheritanceFlags,PropagationFlags | Format-List
}
$canary = 'C:\TarawaRehearsal\supervisor-evidence\synthetic-acl-canary-2f9505c6-0cef-4c4c-b52b-a462d25afcb0.txt'
try {
    $existing = Get-Item -LiteralPath $canary -Force -ErrorAction Stop
    throw 'Selected canary path already exists.'
} catch [System.Management.Automation.ItemNotFoundException] {
    Write-Output 'CANARY_ABSENT'
}
```

The operator reports that `C:\` is owned by `NT SERVICE\TrustedInstaller` with protected inheritance and its displayed ACL matches the earlier verification, including the inherit-only numeric mask and capability ACE. `C:\TarawaRehearsal` is owned by `BUILTIN\Administrators` with protected inheritance; SYSTEM and Administrators have explicit FullControl and `TRPgSvc` and `TRRehearsal` have explicit ReadAndExecute/Synchronize. `C:\TarawaRehearsal\supervisor-evidence` is owned by `SALUT\tebak` with protected inheritance; `TRRehearsal` has an explicit Modify/DeleteSubdirectoriesAndFiles deny and SYSTEM, Administrators and owner have explicit FullControl. The reported ACEs on both rehearsal directories are non-inherited, inherit to containers and objects, and have no propagation flags. These are point-in-time configuration observations, not proof of effective access or race resistance.

## Required Restricted-Terminal Preflight

**PASS, operator-reported.** The operator reports identity `SALUT\TRRehearsal`, SID `S-1-5-21-2370088039-1672668210-2177582017-1004`, `ElevatedAdministrator: False`, PowerShell process ID `11328`, and no command errors. The operator visually verified the output through a screenshot, which the assistant did not independently inspect. The restricted terminal remains open. No canary or active filesystem probe was created or performed.

```powershell
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($identity.Name -ine 'SALUT\TRRehearsal' -or $identity.User.Value -ne 'S-1-5-21-2370088039-1672668210-2177582017-1004') { throw 'Wrong restricted identity.' }
if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Unexpected administrator token.' }
[pscustomobject]@{ Identity=$identity.Name; SID=$identity.User.Value; ElevatedAdministrator=$false; PowerShellProcessId=$PID } | Format-List
```

This is a point-in-time token identity/elevation observation only; it does not prove filesystem effective access or independent process completion.

## Operator Checkpoint 2: Owner Canary Creation

**PASS for controlled creation and the reported integrity/ACL checks, operator-reported.** The operator reports `CANARY_CREATED_PENDING_REVIEW`, the exact approved path, volume serial `B6A4AB3F`, 64 bytes, SHA-256 `CA9E02A7CF94BDDE704AA5995A5A0789EB11D0FF91D3480B72AD1FF4D2AF43EC`, owner `BUILTIN\Administrators`, `CreationHandleClosed: True`, matching scripted file IDs, matching directory ACL checks and no errors. The four inherited file ACEs were reported as `TRRehearsal` Deny Modify/DeleteSubdirectoriesAndFiles and SYSTEM, Administrators and `SALUT\tebak` Allow FullControl; all had no inheritance or propagation flags. The operator visually reviewed three screenshots; the assistant did not independently inspect them. The subsequently reported creation-time `$lockedId` is `0X0000000000000000005300000004D41F`.

```powershell
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($identity.Name -ine 'SALUT\tebak' -or $identity.User.Value -ne 'S-1-5-21-2370088039-1672668210-2177582017-1001' -or -not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Wrong owner identity or unelevated token.' }
$volume = Get-Volume -DriveLetter C -ErrorAction Stop
$disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'" -ErrorAction Stop
if ($volume.FileSystem -ne 'NTFS' -or $volume.HealthStatus -ne 'Healthy' -or [string]::IsNullOrWhiteSpace($disk.VolumeSerialNumber)) { throw 'Unexpected or incomplete volume state.' }
function Assert-DirectoryAcl($path, $owner, $expected) {
    $item = Get-Item -LiteralPath $path -Force -ErrorAction Stop
    if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Not an ordinary directory: $path" }
    $acl = Get-Acl -LiteralPath $path -ErrorAction Stop
    if ($acl.Owner -ine $owner -or -not $acl.AreAccessRulesProtected) { throw "Unexpected owner or inheritance: $path" }
    $actual = @($acl.Access | ForEach-Object { '{0}|{1}|{2}|{3}|{4}|{5}' -f $_.IdentityReference.Value,$_.AccessControlType,([int]$_.FileSystemRights),([int]$_.InheritanceFlags),([int]$_.PropagationFlags),$_.IsInherited } | Sort-Object)
    if (($actual -join "`n") -ine ((@($expected) | Sort-Object) -join "`n")) { throw "ACL differs from verified configuration: $path" }
    return $acl.Sddl
}
$rootExpected = @(
    'NT AUTHORITY\Authenticated Users|Allow|4|0|0|False',
    'NT AUTHORITY\Authenticated Users|Allow|-536805376|3|2|False',
    'NT AUTHORITY\SYSTEM|Allow|2032127|3|0|False',
    'BUILTIN\Administrators|Allow|2032127|3|0|False',
    'BUILTIN\Users|Allow|1179817|3|0|False',
    'S-1-15-3-65536-1888954469-739942743-1668119174-2468466756-4239452838-1296943325-355587736-700089176|Allow|1048737|0|0|False'
)
$parentExpected = @(
    'NT AUTHORITY\SYSTEM|Allow|2032127|3|0|False',
    'BUILTIN\Administrators|Allow|2032127|3|0|False',
    'SALUT\TRPgSvc|Allow|1179817|3|0|False',
    'SALUT\TRRehearsal|Allow|1179817|3|0|False'
)
$directoryExpected = @(
    'SALUT\TRRehearsal|Deny|197119|3|0|False',
    'NT AUTHORITY\SYSTEM|Allow|2032127|3|0|False',
    'BUILTIN\Administrators|Allow|2032127|3|0|False',
    'SALUT\tebak|Allow|2032127|3|0|False'
)
$rootSddl = Assert-DirectoryAcl 'C:\' 'NT SERVICE\TrustedInstaller' $rootExpected
$parentSddl = Assert-DirectoryAcl 'C:\TarawaRehearsal' 'BUILTIN\Administrators' $parentExpected
$directorySddl = Assert-DirectoryAcl 'C:\TarawaRehearsal\supervisor-evidence' 'SALUT\tebak' $directoryExpected
$canary = 'C:\TarawaRehearsal\supervisor-evidence\synthetic-acl-canary-2f9505c6-0cef-4c4c-b52b-a462d25afcb0.txt'
try { $null = Get-Item -LiteralPath $canary -Force -ErrorAction Stop; throw 'Selected canary path already exists.' }
catch [System.Management.Automation.ItemNotFoundException] { }
$marker = 'TARAWA_SYNTHETIC_ACL_CANARY_2f9505c6-0cef-4c4c-b52b-a462d25afcb0'
$expectedHash = 'CA9E02A7CF94BDDE704AA5995A5A0789EB11D0FF91D3480B72AD1FF4D2AF43EC'
$bytes = [Text.Encoding]::UTF8.GetBytes($marker)
if ($bytes.Length -ne 64 -or [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)) -cne $expectedHash) { throw 'Synthetic marker mismatch.' }
$handle = [IO.File]::Open($canary,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::Read)
try {
    $handle.Write($bytes,0,$bytes.Length)
    $handle.Flush($true)
    $lockedOutput = @(& 'C:\Windows\System32\fsutil.exe' file queryfileid $canary)
    if ($LASTEXITCODE -ne 0) { throw 'File ID query failed while creation handle was open.' }
    $lockedMatch = [regex]::Match(($lockedOutput -join ' '),'(?i)0x[0-9a-f]{16,32}\b')
    if (-not $lockedMatch.Success) { throw 'File ID output was ambiguous.' }
    $lockedId = $lockedMatch.Value.ToUpperInvariant()
} finally { $handle.Dispose() }
$closedOutput = @(& 'C:\Windows\System32\fsutil.exe' file queryfileid $canary)
if ($LASTEXITCODE -ne 0) { throw 'File ID query failed after handle closure.' }
$closedMatch = [regex]::Match(($closedOutput -join ' '),'(?i)0x[0-9a-f]{16,32}\b')
if (-not $closedMatch.Success -or $closedMatch.Value.ToUpperInvariant() -cne $lockedId) { throw 'File ID changed or was ambiguous; preserve canary.' }
$item = Get-Item -LiteralPath $canary -Force -ErrorAction Stop
if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.FullName -ine $canary -or $item.Length -ne 64) { throw 'Canary path, type or size mismatch; preserve canary.' }
$actualBytes = [IO.File]::ReadAllBytes($canary)
$actualHash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($actualBytes))
if ($actualHash -cne $expectedHash -or [Text.Encoding]::UTF8.GetString($actualBytes) -cne $marker) { throw 'Canary contents or SHA-256 mismatch; preserve canary.' }
$fileAcl = Get-Acl -LiteralPath $canary -ErrorAction Stop
if ($fileAcl.Owner -notin @('SALUT\tebak','BUILTIN\Administrators')) { throw 'Unexpected canary owner; preserve canary.' }
$fileExpected = @(
    'SALUT\TRRehearsal|Deny|197119|0|0|True',
    'NT AUTHORITY\SYSTEM|Allow|2032127|0|0|True',
    'BUILTIN\Administrators|Allow|2032127|0|0|True',
    'SALUT\tebak|Allow|2032127|0|0|True'
)
$fileActual = @($fileAcl.Access | ForEach-Object { '{0}|{1}|{2}|{3}|{4}|{5}' -f $_.IdentityReference.Value,$_.AccessControlType,([int]$_.FileSystemRights),([int]$_.InheritanceFlags),([int]$_.PropagationFlags),$_.IsInherited } | Sort-Object)
if (($fileActual -join "`n") -ine (($fileExpected | Sort-Object) -join "`n")) { throw 'Unexpected canary ACL; preserve canary.' }
if ((Assert-DirectoryAcl 'C:\' 'NT SERVICE\TrustedInstaller' $rootExpected) -cne $rootSddl -or (Assert-DirectoryAcl 'C:\TarawaRehearsal' 'BUILTIN\Administrators' $parentExpected) -cne $parentSddl -or (Assert-DirectoryAcl 'C:\TarawaRehearsal\supervisor-evidence' 'SALUT\tebak' $directoryExpected) -cne $directorySddl) { throw 'Directory ACL changed; preserve canary.' }
[pscustomobject]@{ Status='CANARY_CREATED_PENDING_REVIEW'; Path=$item.FullName; VolumeSerial=$disk.VolumeSerialNumber; FileId=$lockedId; Size=$item.Length; SHA256=$actualHash; Owner=$fileAcl.Owner; CreationHandleClosed=$true } | Format-List
$fileAcl.Access | Select-Object IdentityReference,AccessControlType,FileSystemRights,IsInherited,InheritanceFlags,PropagationFlags | Format-List
```

The operator reports that the command completed and the canary remains in place. The file-ID comparisons were path-based and do not prove all parent path-race defenses. Do not rerun creation or create another canary.

## Required Owner File-ID Checkpoint

**PASS, operator-reported.** The operator reports that the existing elevated owner terminal returned identity `SALUT\tebak`, `ElevatedAdministrator: True`, creation-time file ID `0X0000000000000000005300000004D41F`, and no command errors. The operator visually verified the output in a screenshot; the assistant did not independently inspect it. The recorded value came from the creation-time `$lockedId` variable, not a later file query.

```powershell
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($identity.Name -ine 'SALUT\tebak' -or $identity.User.Value -ne 'S-1-5-21-2370088039-1672668210-2177582017-1001' -or -not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Wrong owner identity or unelevated token.' }
$recordedId = Get-Variable -Name lockedId -ValueOnly -ErrorAction Stop
if ($recordedId -isnot [string] -or $recordedId -cnotmatch '^0X[0-9A-F]{16,32}$') { throw 'Creation-time file ID missing or malformed; preserve canary.' }
[pscustomobject]@{ Identity=$identity.Name; ElevatedAdministrator=$true; CreationTimeFileId=$recordedId } | Format-List
```

The canary remains in place. The creation-time ID is recorded as operator-reported evidence and must be compared with the current canary before the restricted attempt.

## Required Owner Read-Only Reconfirmation

**PASS, operator-reported.** The operator reports that the existing elevated `SALUT\tebak` PowerShell 7 terminal returned `CANARY_RECONFIRMED_PENDING_REVIEW`, volume `B6A4AB3F`, file ID `0X0000000000000000005300000004D41F`, size `64`, SHA-256 `CA9E02A7CF94BDDE704AA5995A5A0789EB11D0FF91D3480B72AD1FF4D2AF43EC`, owner `BUILTIN\Administrators`, `ReadHandleClosed: True`, passing scripted parent-directory ACL comparisons and no command errors. The operator reports that the current file ID matches the creation-time ID. The four inherited ACEs were again reported as `TRRehearsal` Deny Modify/DeleteSubdirectoriesAndFiles and SYSTEM, Administrators and `SALUT\tebak` Allow FullControl, with no inheritance or propagation flags. The operator visually reviewed two screenshots; the assistant did not independently inspect them. The file and directory checks are path-based and do not prove complete race-free identity binding.

```powershell
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($identity.Name -ine 'SALUT\tebak' -or $identity.User.Value -ne 'S-1-5-21-2370088039-1672668210-2177582017-1001' -or -not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Wrong owner identity or unelevated token.' }
$volume = Get-Volume -DriveLetter C -ErrorAction Stop
$disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'" -ErrorAction Stop
if ($volume.FileSystem -ne 'NTFS' -or $volume.HealthStatus -ne 'Healthy' -or $disk.VolumeSerialNumber -cne 'B6A4AB3F') { throw 'Volume mismatch; stop.' }
function Assert-ProbeDirectoryAcl($path, $owner, $expected) {
    $item = Get-Item -LiteralPath $path -Force -ErrorAction Stop
    if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Not an ordinary directory: $path" }
    $acl = Get-Acl -LiteralPath $path -ErrorAction Stop
    if ($acl.Owner -ine $owner -or -not $acl.AreAccessRulesProtected) { throw "Unexpected owner or inheritance: $path" }
    $actual = @($acl.Access | ForEach-Object { '{0}|{1}|{2}|{3}|{4}|{5}' -f $_.IdentityReference.Value,$_.AccessControlType,([int]$_.FileSystemRights),([int]$_.InheritanceFlags),([int]$_.PropagationFlags),$_.IsInherited } | Sort-Object)
    if (($actual -join "`n") -ine ((@($expected) | Sort-Object) -join "`n")) { throw "ACL differs from verified configuration: $path" }
    return $acl.Sddl
}
$rootExpected = @(
    'NT AUTHORITY\Authenticated Users|Allow|4|0|0|False',
    'NT AUTHORITY\Authenticated Users|Allow|-536805376|3|2|False',
    'NT AUTHORITY\SYSTEM|Allow|2032127|3|0|False',
    'BUILTIN\Administrators|Allow|2032127|3|0|False',
    'BUILTIN\Users|Allow|1179817|3|0|False',
    'S-1-15-3-65536-1888954469-739942743-1668119174-2468466756-4239452838-1296943325-355587736-700089176|Allow|1048737|0|0|False'
)
$parentExpected = @(
    'NT AUTHORITY\SYSTEM|Allow|2032127|3|0|False',
    'BUILTIN\Administrators|Allow|2032127|3|0|False',
    'SALUT\TRPgSvc|Allow|1179817|3|0|False',
    'SALUT\TRRehearsal|Allow|1179817|3|0|False'
)
$directoryExpected = @(
    'SALUT\TRRehearsal|Deny|197119|3|0|False',
    'NT AUTHORITY\SYSTEM|Allow|2032127|3|0|False',
    'BUILTIN\Administrators|Allow|2032127|3|0|False',
    'SALUT\tebak|Allow|2032127|3|0|False'
)
$rootSddl = Assert-ProbeDirectoryAcl 'C:\' 'NT SERVICE\TrustedInstaller' $rootExpected
$parentSddl = Assert-ProbeDirectoryAcl 'C:\TarawaRehearsal' 'BUILTIN\Administrators' $parentExpected
$directorySddl = Assert-ProbeDirectoryAcl 'C:\TarawaRehearsal\supervisor-evidence' 'SALUT\tebak' $directoryExpected
$canary = 'C:\TarawaRehearsal\supervisor-evidence\synthetic-acl-canary-2f9505c6-0cef-4c4c-b52b-a462d25afcb0.txt'
$expectedId = '0X0000000000000000005300000004D41F'
$expectedHash = 'CA9E02A7CF94BDDE704AA5995A5A0789EB11D0FF91D3480B72AD1FF4D2AF43EC'
$item = Get-Item -LiteralPath $canary -Force -ErrorAction Stop
if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.FullName -ine $canary -or $item.Length -ne 64) { throw 'Canary path, type or size mismatch; preserve canary.' }
$handle = [IO.File]::Open($canary,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
try {
    if ($handle.Length -ne 64) { throw 'Open canary size mismatch; preserve canary.' }
    $idOutput = @(& 'C:\Windows\System32\fsutil.exe' file queryfileid $canary)
    if ($LASTEXITCODE -ne 0) { throw 'Current file ID query failed; preserve canary.' }
    $idMatch = [regex]::Match(($idOutput -join ' '),'(?i)0x[0-9a-f]{16,32}\b')
    if (-not $idMatch.Success -or $idMatch.Value.ToUpperInvariant() -cne $expectedId) { throw 'File ID mismatch or ambiguous; preserve canary.' }
    $actualHash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($handle))
    if ($actualHash -cne $expectedHash) { throw 'Canary SHA-256 mismatch; preserve canary.' }
    $fileAcl = Get-Acl -LiteralPath $canary -ErrorAction Stop
    if ($fileAcl.Owner -ine 'BUILTIN\Administrators') { throw 'Canary owner mismatch; preserve canary.' }
    $fileExpected = @(
        'SALUT\TRRehearsal|Deny|197119|0|0|True',
        'NT AUTHORITY\SYSTEM|Allow|2032127|0|0|True',
        'BUILTIN\Administrators|Allow|2032127|0|0|True',
        'SALUT\tebak|Allow|2032127|0|0|True'
    )
    $fileActual = @($fileAcl.Access | ForEach-Object { '{0}|{1}|{2}|{3}|{4}|{5}' -f $_.IdentityReference.Value,$_.AccessControlType,([int]$_.FileSystemRights),([int]$_.InheritanceFlags),([int]$_.PropagationFlags),$_.IsInherited } | Sort-Object)
    if (($fileActual -join "`n") -ine (($fileExpected | Sort-Object) -join "`n")) { throw 'Canary ACL mismatch; preserve canary.' }
    if ((Assert-ProbeDirectoryAcl 'C:\' 'NT SERVICE\TrustedInstaller' $rootExpected) -cne $rootSddl -or (Assert-ProbeDirectoryAcl 'C:\TarawaRehearsal' 'BUILTIN\Administrators' $parentExpected) -cne $parentSddl -or (Assert-ProbeDirectoryAcl 'C:\TarawaRehearsal\supervisor-evidence' 'SALUT\tebak' $directoryExpected) -cne $directorySddl) { throw 'Directory ACL changed; preserve canary.' }
} finally { $handle.Dispose() }
[pscustomobject]@{ Status='CANARY_RECONFIRMED_PENDING_REVIEW'; Identity=$identity.Name; ElevatedAdministrator=$true; Path=$item.FullName; VolumeSerial=$disk.VolumeSerialNumber; FileId=$idMatch.Value.ToUpperInvariant(); Size=$item.Length; SHA256=$actualHash; Owner=$fileAcl.Owner; ReadHandleClosed=$true } | Format-List
$fileAcl.Access | Select-Object IdentityReference,AccessControlType,FileSystemRights,IsInherited,InheritanceFlags,PropagationFlags | Format-List
```

The operator-reported values match the recorded creation baseline. This reconfirmation is a point-in-time observation and does not establish restricted effective access or eliminate path-replacement races.

## Operator Checkpoint 3: Restricted Write-Open

**PASS for the specific attempted write-open, operator-reported. DO NOT REPEAT.** The operator reports identity, SID, non-elevation and PowerShell PID `11328` checks passed; the single attempt returned `WRITE_OPEN_DENIED_ACCESS_DENIED`, `System.UnauthorizedAccessException`, HRESULT `0x80070005`, `AttemptCount: 1` and `BytesWritten: 0`. The operator reports no retry or unexpected command errors. The complete screenshot was visually reviewed by the operator, not independently inspected by the assistant. A denial may come from an ancestor and is not complete effective-access proof.

```powershell
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($identity.Name -ine 'SALUT\TRRehearsal' -or $identity.User.Value -ne 'S-1-5-21-2370088039-1672668210-2177582017-1004' -or $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) -or $PID -ne 11328) { throw 'Wrong restricted identity, elevation or PowerShell PID; stop.' }
$canary = 'C:\TarawaRehearsal\supervisor-evidence\synthetic-acl-canary-2f9505c6-0cef-4c4c-b52b-a462d25afcb0.txt'
$handle = $null
$caught = $null
$closeError = $null
$acquired = $false
try {
    $handle = [IO.File]::Open($canary,[IO.FileMode]::Open,[IO.FileAccess]::Write,[IO.FileShare]::ReadWrite)
    $acquired = $true
} catch {
    $caught = $_.Exception
} finally {
    if ($null -ne $handle) { try { $handle.Dispose() } catch { $closeError = $_.Exception } }
}
if ($acquired) {
    $result = if ($null -eq $closeError) { 'FAIL_WRITE_OPEN_ALLOWED_HANDLE_CLOSED' } else { 'FAIL_WRITE_OPEN_ALLOWED_CLOSE_UNVERIFIED' }
    [pscustomobject]@{ Result=$result; AttemptCount=1; BytesWritten=0 } | Format-List
} elseif ($null -eq $caught) {
    [pscustomobject]@{ Result='INCONCLUSIVE_NO_EXCEPTION'; AttemptCount=1; BytesWritten=0 } | Format-List
} else {
    while ($caught -is [System.Management.Automation.MethodInvocationException] -and $null -ne $caught.InnerException) { $caught = $caught.InnerException }
    $type = $caught.GetType().FullName
    $code = '0x{0:X8}' -f [BitConverter]::ToUInt32([BitConverter]::GetBytes([int]$caught.HResult),0)
    $result = if ($caught -is [UnauthorizedAccessException] -and $code -eq '0x80070005') { 'WRITE_OPEN_DENIED_ACCESS_DENIED' }
    elseif ($caught -is [IO.FileNotFoundException]) { 'INCONCLUSIVE_FILE_NOT_FOUND' }
    elseif ($caught -is [IO.DirectoryNotFoundException]) { 'INCONCLUSIVE_DIRECTORY_NOT_FOUND' }
    elseif ($caught -is [IO.IOException] -and $code -eq '0x80070020') { 'INCONCLUSIVE_SHARING_VIOLATION' }
    elseif ($caught -is [IO.IOException] -and $code -eq '0x80070021') { 'INCONCLUSIVE_LOCK_VIOLATION' }
    else { 'INCONCLUSIVE_OTHER_ERROR' }
    [pscustomobject]@{ Result=$result; ExceptionType=$type; HResult=$code; AttemptCount=1; BytesWritten=0 } | Format-List
}
```

The operator-reported result matches the expected access-denied classification. Do not repeat this command. Preserve the canary for the owner-side post-probe identity and integrity verification below.

## Operator Checkpoint 4: Owner Post-Probe Verification

**PASS, operator-reported.** The operator reports that the elevated `SALUT\tebak` terminal returned `CANARY_RECONFIRMED_PENDING_REVIEW`, volume `B6A4AB3F`, file ID `0X0000000000000000005300000004D41F`, size `64`, SHA-256 `CA9E02A7CF94BDDE704AA5995A5A0789EB11D0FF91D3480B72AD1FF4D2AF43EC`, owner `BUILTIN\Administrators` and `ReadHandleClosed: True`. All four inherited file ACEs matched, and no directory ACL mismatch or execution error was reported. The operator visually reviewed screenshots; the assistant did not independently inspect them. These reported values match the creation-time and pre-probe observations.

The command recorded under [Required Owner Read-Only Reconfirmation](#required-owner-read-only-reconfirmation) was used for this post-probe observation. Its directory and `fsutil` checks are path-based; they do not prove all parent path-race defenses.

## Operator Checkpoint 5: Cleanup Blocked

**INCONCLUSIVE / NOT EXECUTED. Preserve the canary.** No cleanup command is supplied because the requested same-handle identity-and-delete safety condition is not established by the current evidence or an existing reviewed helper. Do not use `Remove-Item`, a path-based delete, wildcards, recursive deletion, `DELETE_ON_CLOSE`, ACL changes or ownership changes as a substitute.

The prior checks obtained the displayed 128-bit ID from `fsutil` using a path while a separate stream handle was open. They did not record an independently compared `FILE_ID_INFO` value read from the exact handle that would later be used for deletion. A targeted search of repository PowerShell and JavaScript module files found no reviewed helper that opens this exact file without following a final reparse point, binds the recorded volume and full file ID to that deletion handle, verifies content and security on that same object, and then applies deletion through the same handle. This targeted search is not an inventory of every binary or file in the workspace. The conversion between the recorded `fsutil` text and the API's 128-bit byte representation has not been independently validated for this volume. Parent-directory path resolution and hard-link behavior also remain unverified.

Windows documents [GetFileInformationByHandleEx](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-getfileinformationbyhandleex) with `FileIdInfo` and [FILE_ID_INFO](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_id_info) for handle-bound volume/file identity, and [SetFileInformationByHandle](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-setfileinformationbyhandle) with `FileDispositionInfo` for deletion on an appropriately opened handle. Their existence establishes a possible approach, not that an untested PowerShell/interop command is safe here. `FILE_FLAG_DELETE_ON_CLOSE` would schedule deletion before all validation and is unsuitable for the requested fail-closed ordering.

Before a later cleanup, separately review and authorize a non-destructive, handle-bound identity/ACL feasibility check and, if needed, a vetted helper tested against separately authorized disposable fixtures. It must compare the exact 128-bit file ID and volume using a verified representation, inspect file attributes and security on the same handle, preserve the correct directory/link boundary, and only then request deletion through that same verified handle. All checks must fail closed; verify path absence and unchanged directory ACLs after any successful deletion. An access denial, sharing violation, mismatch, unsupported API, uncertain hard-link/path binding or cleanup error remains INCONCLUSIVE/CLEANUP_FAILED and must not trigger a retry or path-based fallback. No such check or cleanup was executed in this session.

## Preflight And Probe Results

| Requirement | Status |
|---|---|
| Reference hashes | PASS, as recorded above. |
| Selected canary uniqueness / absence | PASS at checkpoint 1, operator-reported; must be checked again immediately before creation. |
| Current owner identity, path chain and ACLs | PASS at checkpoint 1, operator-reported; must be checked again immediately before creation. |
| Current restricted terminal identity and non-elevation | PASS, operator-reported; PowerShell PID 11328. |
| Canary file identity, size, ACL, content and SHA-256 | PASS for operator-reported creation and current pre-probe reconfirmation; file ID `0X0000000000000000005300000004D41F`. |
| Restricted open-existing write-access result / exact exception | PASS, operator-reported: `WRITE_OPEN_DENIED_ACCESS_DENIED`; `System.UnauthorizedAccessException`; `0x80070005`; one attempt; zero bytes written. |
| Post-probe identity and integrity verification | PASS, operator-reported: matching volume, file ID, size, SHA-256, owner and file/directory ACL checks; read handle closed. |
| Cleanup | INCONCLUSIVE / NOT EXECUTED; canary remains in place pending a reviewed handle-bound method. |

## Findings And Recommendations

- **Specific tested restricted write-open: PASS, operator-reported.** One attempt returned access denied; post-probe integrity also passed as operator-reported. Cleanup remains INCONCLUSIVE and the denial may originate at an ancestor.
- **Complete NTFS security acceptance: NO-GO.** One future denial would not establish all effective rights, child-file protections or path-race defenses.
- **Request Stage B2 process-completion probe: NO-GO at this checkpoint.** Stage B2 is not authorized or performed.
- **Trusted supervisor implementation: NO-GO.** Independent completion and protected publication remain unverified.
- **Protected evidence publication: NO-GO.** No publication was activated.
- **Physical Android testing: NO-GO.** No physical Android device commands or operations were performed.

Preserve the canary and await a separately reviewed and authorized handle-bound cleanup method. No complete cleanup command is provided because the required identity binding cannot currently be established safely. Do not repeat the restricted attempt.