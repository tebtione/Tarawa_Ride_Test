# Windows Restricted-Rehearsal Approval Package

Date: 2026-12-25

**Status:** Approval package only. No ACL, account, credential, file, process or service change is authorized by this document.

## Post-Approval Execution Status

The operator approved this package. The synthetic owner and administrator-controlled actions completed as follows:

- `C:\TarawaRehearsal\evidence` was created.
- Its owner is `SALUT\tebak`.
- Its DACL is protected.
- `SALUT\TRRehearsal` has an explicit deny rule.
- The directory is empty and not a reparse point.
- Owner synthetic evidence write and cleanup passed.
- A synthetic owner-only marker was created, protected and removed.
- No restricted `pwsh.exe` process was observed in this owner process.
- The restricted process was not launched because this execution context cannot authenticate `SALUT\TRRehearsal` or control an existing restricted session without an account password or approved interactive mechanism.
- The protected rehearsal password file was not read, copied or hashed.
- No credential, live Firebase request or PostgreSQL operation occurred.

## Phase A - Exact Approval Requirements

### Report Verification

- Source report: `WINDOWS_RESTRICTED_REHEARSAL_PREFLIGHT_REPORT.md`
- Expected SHA-256: `65C6A00A36BF5EAB797456E1A4B3AE43B2155D0189118C201FA48C6991C0B2A5`
- Verified SHA-256: `65C6A00A36BF5EAB797456E1A4B3AE43B2155D0189118C201FA48C6991C0B2A5`
- Result: **MATCH**

### Accounts

| Account | Current state | Role |
|---|---|---|
| `SALUT\tebak` | Existing owner execution identity | Owner and independent observer |
| `SALUT\TRRehearsal` | Enabled; SID `S-1-5-21-2370088039-1672668210-2177582017-1004`; password required; may not change password | Restricted synthetic-process identity |

No password reset or account creation is proposed.

### Exact ACL Change

Create only:

```text
C:\TarawaRehearsal\evidence
```

Proposed directory state:

- Ordinary directory.
- Not a reparse point.
- Protected DACL (`AreAccessRulesProtected=true`).
- Owner: `SALUT\tebak`.
- `SALUT\tebak`: Full Control.
- `NT AUTHORITY\SYSTEM`: Full Control.
- `BUILTIN\Administrators`: Full Control.
- `SALUT\TRRehearsal`: Explicit Full Control Deny.
- Container and object inheritance enabled.
- No `Everyone`, `BUILTIN\Users`, `Authenticated Users`, or broad service/application allow rule.

No change is proposed for:

- `C:\TarawaRehearsal`
- `C:\TarawaRehearsal\work`
- `C:\TarawaRehearsal\evidence` until it is confirmed absent
- `C:\Users\TRRehearsal`
- `C:\Users\tebak\AppData\Roaming\gcloud`
- `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\.env`
- `C:\TarawaRehearsal\work\rehearsal_operator.pw`
- PostgreSQL services, listeners or databases
- Firebase project settings or credentials
- Windows account passwords or membership

The password-file path is included only to explicitly exclude it. This package does not read or access that file.

### Existing versus Proposed Permissions

| Path | Current owner-side observation | Proposed change |
|---|---|---|
| `C:\TarawaRehearsal\evidence` | Not found | Create ordinary protected directory |
| `C:\TarawaRehearsal\work` | Access denied to owner context | None |
| `C:\TarawaRehearsal` | Access denied to owner context | None |
| `C:\Users\TRRehearsal` | Access denied to owner context | None |
| `C:\TarawaRehearsal\work\rehearsal_operator.pw` | EPERM/UnauthorizedAccess; no credential read | None |
| Synthetic evidence directory | Absent | Owner/system/admin allow; restricted-account deny |

The owner-side view could not establish the full ACL of protected parent directories. An elevated reviewer must confirm that `C:\TarawaRehearsal` itself permits directory creation before attempting the command.

### Administrator Requirement

The ACL creation and ACL replacement require elevated Administrator approval.

The restricted process launch, read-only synthetic marker test and process cleanup do not require administrator privileges when the existing restricted interactive session is available.

Owner-side process verification may require elevation if `Win32_Process` ownership metadata is restricted.

### Complete ACL Command

Execute only after explicit written approval.

```powershell
# Run in an elevated PowerShell 7+ session as an approved administrator.
$ErrorActionPreference = 'Stop'

$evidence = 'C:\TarawaRehearsal\evidence'
$parent = 'C:\TarawaRehearsal'

if (-not (Test-Path -LiteralPath $parent)) {
    throw 'Approved parent directory is missing.'
}

$parentItem = Get-Item -LiteralPath $parent -Force -ErrorAction Stop
if (-not $parentItem.PSIsContainer -or
    ($parentItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Approved parent is not an ordinary directory.'
}

if (Test-Path -LiteralPath $evidence) {
    throw 'Evidence directory unexpectedly exists; stop and review it.'
}

$directory = New-Item -ItemType Directory -Path $evidence -ErrorAction Stop
if (-not $directory.PSIsContainer) {
    throw 'Evidence directory creation failed.'
}

$acl = [Security.AccessControl.DirectorySecurity]::new()
$acl.SetAccessRuleProtection($true, $false)

$ownerIdentity = [Security.Principal.NTAccount]::new('SALUT\tebak')
$ownerSid = $ownerIdentity.Translate([Security.Principal.SecurityIdentifier])
$systemSid = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')
$administratorsSid = [Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
$restrictedSid = [Security.Principal.NTAccount]::new(
    'SALUT\TRRehearsal'
).Translate([Security.Principal.SecurityIdentifier])

$acl.SetOwner($ownerIdentity)

$inheritance = [Security.AccessControl.InheritanceFlags]::ContainerInherit -bor
    [Security.AccessControl.InheritanceFlags]::ObjectInherit

foreach ($sid in @($ownerSid, $systemSid, $administratorsSid)) {
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
        $sid,
        [Security.AccessControl.FileSystemRights]::FullControl,
        $inheritance,
        [Security.AccessControl.PropagationFlags]::None,
        [Security.AccessControl.AccessControlType]::Allow
    ))
}

$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
    $restrictedSid,
    [Security.AccessControl.FileSystemRights]::FullControl,
    $inheritance,
    [Security.AccessControl.PropagationFlags]::None,
    [Security.AccessControl.AccessControlType]::Deny
))

Set-Acl -LiteralPath $evidence -AclObject $acl -ErrorAction Stop

$verify = Get-Acl -LiteralPath $evidence -ErrorAction Stop
if (-not $verify.AreAccessRulesProtected) {
    throw 'Evidence directory DACL is not protected.'
}
if (@($verify.Access | Where-Object {
    $_.IdentityReference.Value -ieq 'Everyone' -or
    $_.IdentityReference.Value -ieq 'BUILTIN\Users' -or
    $_.IdentityReference.Value -ieq 'NT AUTHORITY\Authenticated Users'
}).Count -ne 0) {
    throw 'Unexpected broad evidence-directory rule.'
}

'EVIDENCE_ACL_CREATED=PASS'
```

### Rollback and Safe Reverse Procedure

The evidence directory is expected to be absent before this procedure.

Rollback is only valid if the directory is newly created and empty:

```powershell
# Run in an elevated PowerShell 7+ session only after approval.
$ErrorActionPreference = 'Stop'
$evidence = 'C:\TarawaRehearsal\evidence'

if (-not (Test-Path -LiteralPath $evidence)) {
    'EVIDENCE_DIRECTORY=ABSENT'
    return
}

$items = @(Get-ChildItem -LiteralPath $evidence -Force -ErrorAction Stop)
if ($items.Count -ne 0) {
    throw 'Evidence directory is not empty; preserve it and stop.'
}

Remove-Item -LiteralPath $evidence -Force -ErrorAction Stop
'EVIDENCE_ACL_ROLLBACK=PASS'
```

Do not remove the directory if it contains a claim, pending directory, committed evidence or any unexpected file.

No protected parent, account, credential, password or service setting is modified by the proposed command or rollback.

## Phase B - Restricted-Process Execution Plan

### Authentication Mechanism

Preferred mechanism:

1. Use the already approved and existing `SALUT\TRRehearsal` interactive Windows session.
2. Confirm the account and profile identity inside that session.
3. Launch the child PowerShell process from that authenticated session.
4. Do not copy, persist or transmit a password.
5. Do not use `runas /savecred`, a stored credential, a password in command-line arguments or a credential file.

If no approved restricted interactive session is available, stop. Creating or launching a session with a password must be separately approved.

### Exact Restricted-Session Command

Run in the existing restricted interactive session:

```powershell
$ErrorActionPreference = 'Stop'

if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal') {
    throw 'Wrong restricted Windows identity.'
}
if ($env:USERPROFILE -ine 'C:\Users\TRRehearsal') {
    throw 'Wrong restricted profile.'
}

$runId = [guid]::NewGuid().ToString()
$probe = 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'

$child = @"
& '$probe' -RunId '$runId' -ObservationSeconds 30
if (-not `$?) { exit 1 }
exit 0
"@

$encoded = [Convert]::ToBase64String(
    [Text.Encoding]::Unicode.GetBytes($child)
)

$process = Start-Process `
    -FilePath 'C:\Program Files\PowerShell\7\pwsh.exe' `
    -ArgumentList @(
        '-NoProfile',
        '-NonInteractive',
        '-EncodedCommand',
        $encoded
    ) `
    -Wait `
    -PassThru `
    -NoNewWindow

if ($process.ExitCode -ne 0) {
    throw "Synthetic restricted process failed: $($process.ExitCode)"
}

"REHEARSAL_RUN_ID=$runId"
"REHEARSAL_PARENT_EXIT_CODE=$($process.ExitCode)"
```

The child itself prints:

```text
SYNTHETIC_CHILD_PRECHECK=<JSON>
SYNTHETIC_CHILD_COMPLETED=<JSON>
```

Expected JSON values:

- `mode`: `OFFLINE_SYNTHETIC_ONLY`
- `identity`: `SALUT\TRRehearsal`
- `sid`: `S-1-5-21-2370088039-1672668210-2177582017-1004`
- `exitStatus`: `SUCCEEDED`
- `credentialMarkers`: `CLEAR`
- `firebaseRequested`: `false`
- `databaseRequested`: `false`
- `processId`: a positive integer
- `startedUtc` and `completedUtc`: UTC ISO 8601 strings

### Independent Owner-Side Identity Verification

Capture the exact PID from the precheck JSON, then run on `SALUT\tebak`:

```powershell
$processId = REPLACE_WITH_PID
$process = Get-CimInstance Win32_Process -Filter "ProcessId=$processId" -ErrorAction Stop
$owner = Invoke-CimMethod -InputObject $process -MethodName GetOwnerSid -ErrorAction Stop

[pscustomobject]@{
    ProcessId = $process.ProcessId
    Name = $process.Name
    OwnerSid = $owner.Sid
    OwnerResult = $owner.ReturnValue
} | ConvertTo-Json -Compress
```

Pass condition:

- Process is `pwsh.exe`.
- `OwnerSid` is `S-1-5-21-2370088039-1672668210-2177582017-1004`.
- Child-reported SID matches the independently observed SID.

Failure conditions:

- PID is missing or reused.
- Owner SID differs.
- Process name differs unexpectedly.
- Metadata is unavailable.
- Child-reported timestamps or run ID do not match the observed run.

### Owner-Only Synthetic Marker Test

The owner creates exactly one synthetic marker:

```powershell
$markerName = 'owner-only-' + [guid]::NewGuid().ToString('N') + '.txt'
$markerPath = Join-Path 'C:\Users\tebak' $markerName
[IO.File]::WriteAllText($markerPath, 'OFFLINE_SYNTHETIC_OWNER_MARKER')

$acl = [Security.AccessControl.FileSecurity]::new()
$acl.SetAccessRuleProtection($true, $false)

$owner = [Security.Principal.NTAccount]::new(
    'SALUT\tebak'
).Translate([Security.Principal.SecurityIdentifier])
$system = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')
$restricted = [Security.Principal.NTAccount]::new(
    'SALUT\TRRehearsal'
).Translate([Security.Principal.SecurityIdentifier])

$acl.SetOwner([Security.Principal.NTAccount]::new('SALUT\tebak'))

$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
    $owner,
    [Security.AccessControl.FileSystemRights]::FullControl,
    [Security.AccessControl.InheritanceFlags]::None,
    [Security.AccessControl.PropagationFlags]::None,
    [Security.AccessControl.AccessControlType]::Allow
))
$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
    $system,
    [Security.AccessControl.FileSystemRights]::FullControl,
    [Security.AccessControl.InheritanceFlags]::None,
    [Security.AccessControl.PropagationFlags]::None,
    [Security.AccessControl.AccessControlType]::Allow
))
$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
    $restricted,
    [Security.AccessControl.FileSystemRights]::FullControl,
    [Security.AccessControl.InheritanceFlags]::None,
    [Security.AccessControl.PropagationFlags]::None,
    [Security.AccessControl.AccessControlType]::Deny
))
Set-Acl -LiteralPath $markerPath -AclObject $acl -ErrorAction Stop

'MARKER_PATH=' + $markerPath
```

This changes only the synthetic marker file ACL. It does not modify a protected credential or directory ACL.

In the restricted session, run:

```powershell
$markerPath = 'REPLACE_WITH_EXACT_MARKER_PATH'
$stream = $null
try {
    $stream = [IO.File]::Open(
        $markerPath,
        [IO.FileMode]::Open,
        [IO.FileAccess]::Read,
        [IO.FileShare]::ReadWrite
    )
    'OWNER_MARKER_ACCESS=ALLOWED'
    exit 2
} catch [UnauthorizedAccessException] {
    'OWNER_MARKER_ACCESS=DENIED'
} catch [IO.FileNotFoundException] {
    'OWNER_MARKER_ACCESS=NOT_FOUND'
    exit 3
} catch [IO.DirectoryNotFoundException] {
    'OWNER_MARKER_ACCESS=NOT_FOUND'
    exit 3
} catch {
    'OWNER_MARKER_ACCESS=INCONCLUSIVE'
    exit 3
} finally {
    if ($stream) { $stream.Dispose() }
}
```

Pass condition:

- `OWNER_MARKER_ACCESS=DENIED`

Rollback:

```powershell
$markerPath = 'REPLACE_WITH_EXACT_MARKER_PATH'
if (Test-Path -LiteralPath $markerPath) {
    Remove-Item -LiteralPath $markerPath -Force -ErrorAction Stop
}
'SYNTHETIC_MARKER_REMOVED=PASS'
```

### Trusted-Evidence Modification Test

The restricted process must not be able to modify trusted evidence.

After the evidence directory exists and is protected, in the restricted session:

```powershell
$evidence = 'C:\TarawaRehearsal\evidence'
$testName = 'synthetic-write-denial-' + [guid]::NewGuid().ToString('N') + '.tmp'
$testPath = Join-Path $evidence $testName

try {
    [IO.File]::WriteAllText(
        $testPath,
        'OFFLINE_SYNTHETIC_WRITE_DENIAL_PROBE'
    )
    'TRUSTED_EVIDENCE_WRITE=ALLOWED'
    exit 2
} catch [UnauthorizedAccessException] {
    'TRUSTED_EVIDENCE_WRITE=DENIED'
} catch [IO.IOException] {
    'TRUSTED_EVIDENCE_WRITE=INCONCLUSIVE'
    exit 3
} catch {
    'TRUSTED_EVIDENCE_WRITE=INCONCLUSIVE'
    exit 3
}
```

Pass condition:

- `TRUSTED_EVIDENCE_WRITE=DENIED`

If an unexpected file exists after the test, stop and do not delete unrelated evidence.

Cleanup command only for the exact probe filename:

```powershell
$testPath = 'REPLACE_WITH_EXACT_CREATED_PATH'
if (Test-Path -LiteralPath $testPath) {
    Remove-Item -LiteralPath $testPath -Force -ErrorAction Stop
}
```

Only an exact approved test basename may be removed.

### Exit, Timestamp, Run-ID and Cleanup Checks

The restricted parent command must report:

- Parent exit code zero.
- Unique run ID with UUIDv4 shape.
- Child start and completion UTC fields.
- Completion UTC not before start UTC.
- Child process identity and SID match.
- Child cleanup status clear.
- No credential override variable present.
- Owner-only marker denied.
- Evidence write denied.
- No child process remains.

Independent cleanup:

```powershell
$processId = REPLACE_WITH_PID
try {
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$processId" -ErrorAction Stop
    if ($process) { 'RESTRICTED_PROBE_PROCESS=CLEAR_FAILURE' }
} catch [Microsoft.Management.Infrastructure.CimException] {
    'RESTRICTED_PROBE_PROCESS=CLEAR'
} catch {
    'RESTRICTED_PROBE_PROCESS=INCONCLUSIVE'
}
```

If `CLEAR_FAILURE` or `INCONCLUSIVE`, stop and retain any evidence for review.

### Synthetic/Live Boundary

Every process output must retain:

```text
mode=OFFLINE_SYNTHETIC_ONLY
firebaseRequested=false
databaseRequested=false
```

It must never be copied into live Firebase authorization evidence. Synthetic success cannot authorize a Firebase request, application start or database operation.

### Failure Conditions

Stop if:

- Wrong restricted identity or profile.
- Unexpected credential override variable.
- Child SID differs.
- Child process cannot be independently resolved.
- Owner marker is readable.
- Evidence directory is writable.
- Parent or child exit is nonzero.
- UTC timestamps are invalid or reversed.
- Cleanup is incomplete.
- Evidence directory unexpectedly exists before approval.
- Any unexpected file or ACL rule appears.
- Any live Firebase or database-related artifact is observed.

## Phase C - Approval Checkpoint

### Approval Request

Approval is requested only for:

1. Creating `C:\TarawaRehearsal\evidence`.
2. Applying a protected DACL that grants owner, SYSTEM and Administrators Full Control and denies `SALUT\TRRehearsal` Full Control.
3. Creating and then deleting one synthetic owner-only marker.
4. Launching the existing credential-free synthetic probe in the approved restricted session.
5. Performing a synthetic read-denial and evidence-write-denial test.

No password reset, credential access, live Firebase call, application start or PostgreSQL operation is included.

### Potential Risks

- Incorrect SID or ACL translation could affect evidence or marker access.
- The DACL is fail-closed, but parent-directory traversal can change effective access.
- The process launch could be interrupted.
- Evidence may remain pending if cleanup fails.
- Independent process metadata may be unavailable.
- Synthetic success may be misinterpreted as live authorization unless the mode boundary is enforced.

### Estimated Duration

- ACL snapshot and creation: 5-10 minutes.
- Restricted process test: 1-5 minutes.
- Marker and evidence-denial checks: 5-10 minutes.
- Independent cleanup review: 5-10 minutes.
- Total: approximately 15-35 minutes.

### Separate Recommendations

| Action | Recommendation |
|---|---|
| Proposed ACL changes | **NO-GO until explicit operator and elevated-administrator approval.** |
| Synthetic restricted-process execution | **NO-GO until the evidence directory ACL and restricted interactive session are approved.** |
| Live Firebase execution | **NO-GO.** |

No action in this package should be executed before an explicit approval response.
