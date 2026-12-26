# Owner-Side Supervisor Readiness Report

Date: 2026-12-25

## Recommendation

**NO-GO for manual synthetic verification until the administrator prepares and verifies the evidence directory.**

The implementation is offline-ready, but `C:\TarawaRehearsal\supervisor-evidence` does not exist and the owner context could not read the ACL of `C:\TarawaRehearsal`. This is a prerequisite blocker, not a software failure.

**Live Firebase authorization remains false.** No live credential, Firebase lookup, database connection, application startup or payment operation is authorized.

## Phase A Regression Resolution

### Failing Test

- File: `tests/rehearsalAuthentication.test.mjs`
- Operation: module import called `readFileSync()` on `C:\TarawaRehearsal\work\rehearsal_operator.pw` before the test runner could evaluate or skip the suite.
- Reason: owner-context access returned `EPERM`/operation not permitted.
- Classification: expected credential isolation under the owner/restricted boundary, not an application defect.

The test assumed that every full-suite run could read a restricted rehearsal credential. That assumption was wrong. It was changed to:

- defer credential reads until an opted-in rehearsal test executes;
- require `RUN_REHEARSAL_AUTH_TESTS=1`;
- skip all four rehearsal database tests without opt-in;
- report only a sanitized credential error code if opt-in is attempted but credential access fails.

No credential content is logged or read by the default suite.

### Existing Skipped Test

`tests/authentication.test.mjs` skips `isolated project-scoped Firebase authentication and migrations` unless `RUN_ISOLATED_AUTH_TESTS=1`. This is intentional because the test creates an isolated PostgreSQL database and requires a separately configured environment.

### Final Test Results

- Full suite: 153 tests, 148 passed, 5 skipped, 0 failed.
- Rehearsal suite without opt-in: 4 skipped, 0 failed.
- Owner/candidate/process suites: 59 passed, 0 failed.
- `npm run lint`: passed.
- `npm run build`: passed.
- Build warning: existing large JavaScript chunks only.

## Phase B Implementation Verification

The implementation in [OWNER_SIDE_SUPERVISOR.ps1](OWNER_SIDE_SUPERVISOR.ps1) was reconciled with [OWNER_SIDE_SUPERVISOR_VERIFICATION_REPORT.md](OWNER_SIDE_SUPERVISOR_VERIFICATION_REPORT.md).

It requires:

- owner identity `SALUT\tebak`;
- restricted process identity `SALUT\TRRehearsal`;
- restricted SID `S-1-5-21-2370088039-1672668210-2177582017-1004`;
- exact probe executable and command line;
- UUIDv4 run ID;
- start-time boundary within five minutes;
- actual process exit code zero;
- bounded wait timeout;
- duplicate/stale run rejection;
- protected, non-reparse evidence directory;
- restricted-SID write denial;
- atomic `.pending` to `.committed` evidence publication.

It does not create or request credentials and does not contain a live Firebase lookup path.

### Read-Only Path Findings

- `C:\TarawaRehearsal` exists.
- `C:\TarawaRehearsal\evidence` exists and has protected ACL state.
- `C:\TarawaRehearsal\supervisor-evidence` does not exist.
- `C:\Users\TRRehearsal` exists.
- `SALUT\TRRehearsal` is enabled.
- Restricted account has no detected Administrators group membership.
- Owner context could not read `C:\TarawaRehearsal` ACL metadata. This is an isolation observation, not proof of an insecure or secure ACL.

## SHA-256 Hashes

| File | SHA-256 |
|---|---|
| `OWNER_SIDE_SUPERVISOR.ps1` | `A50AE132DEE42EEE1AE05777AE54648733823F0B1121DB0E9761AC3C003DA885` |
| `MANUAL_TRREHEARSAL_PIPE_CHECK.ps1` | `1C6607B98C8197FD392879D42AD21BD9C51444A46570F9D2EC3655556F480BA1` |
| `WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1` | `C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306` |
| `tests/rehearsalAuthentication.test.mjs` | `1A0FC1D69BDB8740195FF63AD907EB1DB055E2D9DA650499C8ED6F43F0D2D8C6` |
| `tests/windowsRestrictedRehearsal.unit.test.mjs` | `929C4D7618E84B01FCC6A6C367F5AF0B73F25B8FB4914F09BC4046DB3186236D` |
| `tests/restrictedFirebaseCredentialLauncher.unit.test.mjs` | `4347436664C36E0363C04C8EF679E09D9D03AC37A8E11BB88E6AAA3D60591095` |

## Manual Prerequisites

Use Administrator PowerShell 7 only to prepare the evidence directory. Do not prepare it as the restricted account. Do not perform database, Firebase or application operations.

### Administrator: create protected evidence directory

Run in an elevated PowerShell 7 session:

```powershell
$EvidenceDirectory = 'C:\TarawaRehearsal\supervisor-evidence'
New-Item -ItemType Directory -Path $EvidenceDirectory -Force

$acl = Get-Acl -LiteralPath $EvidenceDirectory
$acl.SetAccessRuleProtection($true, $false)

$owner = New-Object Security.Principal.NTAccount('SALUT\tebak')
$restricted = New-Object Security.Principal.NTAccount('SALUT\TRRehearsal')
$administrators = New-Object Security.Principal.NTAccount('BUILTIN\Administrators')
$system = New-Object Security.Principal.NTAccount('NT AUTHORITY\SYSTEM')

$inherit = [Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit
$propagate = [Security.AccessControl.PropagationFlags]::None

$acl.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new($owner, [Security.AccessControl.FileSystemRights]::FullControl, $inherit, $propagate, [Security.AccessControl.AccessControlType]::Allow))
$acl.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new($administrators, [Security.AccessControl.FileSystemRights]::FullControl, $inherit, $propagate, [Security.AccessControl.AccessControlType]::Allow))
$acl.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new($system, [Security.AccessControl.FileSystemRights]::FullControl, $inherit, $propagate, [Security.AccessControl.AccessControlType]::Allow))
$acl.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new($restricted, [Security.AccessControl.FileSystemRights]::Write -bor [Security.AccessControl.FileSystemRights]::Modify -bor [Security.AccessControl.FileSystemRights]::Delete -bor [Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles, $inherit, $propagate, [Security.AccessControl.AccessControlType]::Deny))
Set-Acl -LiteralPath $EvidenceDirectory -AclObject $acl

Get-Acl -LiteralPath $EvidenceDirectory | Format-List ProtectedAccessRules, Access
```

Expected:

- directory exists;
- protection is enabled and inherited rules are removed;
- owner, Administrators and SYSTEM have allow rules;
- restricted identity has an explicit deny for write/modify/delete rights;
- no `Everyone` or `BUILTIN\Users` allow rule.

Stop conditions:

- directory exists unexpectedly with data;
- ACL setup reports an unmapped owner/restricted identity;
- restricted negative access is inconclusive;
- a broad principal has write access.

Do not continue if these conditions occur. This directory preparation itself is privileged and requires explicit manual participation.

### Restricted account: verify denied write before the process run

Run in `SALUT\TRRehearsal` PowerShell 7:

```powershell
$EvidenceDirectory = 'C:\TarawaRehearsal\supervisor-evidence'
try {
    $probe = [IO.File]::Open(
        (Join-Path $EvidenceDirectory 'restricted-write-probe.tmp'),
        [IO.FileMode]::CreateNew,
        [IO.FileAccess]::Write,
        [IO.FileShare]::None
    )
    $probe.Dispose()
    throw 'Unexpected evidence-directory write succeeded.'
} catch [UnauthorizedAccessException] {
    'RESTRICTED_WRITE_DENIED'
} catch [IO.IOException] {
    'RESTRICTED_WRITE_INCONCLUSIVE'
}
```

Expected: `RESTRICTED_WRITE_DENIED`. Stop on `RESTRICTED_WRITE_INCONCLUSIVE` or unexpected success.

### Restricted account: start synthetic probe

Run in `SALUT\TRRehearsal` PowerShell 7:

```powershell
$runId = [guid]::NewGuid().ToString()
$notBefore = [DateTime]::UtcNow.ToString('o')
$probePath = 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'

$child = Start-Process `
    -FilePath 'C:\Program Files\PowerShell\7\pwsh.exe' `
    -ArgumentList @(
        '-NoProfile','-NonInteractive','-File',$probePath,
        '-RunId',$runId,'-ObservationSeconds','60'
    ) `
    -PassThru `
    -NoNewWindow

[pscustomobject]@{
    runId = $runId
    processId = $child.Id
    notBeforeUtc = $notBefore
    identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    liveFirebaseAuthorization = $false
} | ConvertTo-Json -Compress
```

Expected:

- identity `SALUT\TRRehearsal`;
- profile `C:\Users\TRRehearsal`;
- UUIDv4 run ID;
- PID;
- UTC `o` timestamp;
- `liveFirebaseAuthorization=false`.

Do not send passwords, credential files or tokens.

### Administrator or owner: start owner supervisor

Calculate the probe hash first:

```powershell
(Get-FileHash -Algorithm SHA256 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1').Hash
```

Run the supervisor from `SALUT\tebak` owner PowerShell 7 after the restricted process has returned its run ID/PID:

```powershell
& 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\OWNER_SIDE_SUPERVISOR.ps1' `
    -ProcessId <PID> `
    -RunId '<UUID>' `
    -NotBeforeUtc '<NOT_BEFORE_O_TIMESTAMP>' `
    -ExpectedProbeSha256 '<PROBE_SHA256>' `
    -EvidenceDirectory 'C:\TarawaRehearsal\supervisor-evidence' `
    -TimeoutSeconds 90
```

Expected record:

- `status=COMMITTED`;
- matching run ID and PID;
- owner identity `SALUT\tebak`;
- restricted identity `SALUT\TRRehearsal`;
- restricted SID exact match;
- executable `C:\Program Files\PowerShell\7\pwsh.exe`;
- process start and completion UTC timestamps;
- `exitCode=0`;
- `liveFirebaseAuthorization=false`;
- evidence path ending in `<run-id>.committed\evidence.json`.

Owner evidence verification:

```powershell
$evidencePath = '<EVIDENCE_PATH_FROM_SUPERVISOR_OUTPUT>'
Get-Item -LiteralPath $evidencePath -Force
Get-Content -LiteralPath $evidencePath -Raw
```

Stop and do not interpret output as success if:

- PID reuse or process start mismatch occurs;
- the process times out or exits nonzero;
- executable or arguments differ;
- evidence directory or restricted negative-write check fails;
- record is pending, duplicate, incomplete or checksum-invalid;
- evidence is created by a process that is not the restricted probe.

## Modified Files

- `tests/rehearsalAuthentication.test.mjs`: corrected opt-in credential setup.
- `OWNER_SIDE_SUPERVISOR.ps1`: native owner-side synthetic supervisor.
- `MANUAL_TRREHEARSAL_PIPE_CHECK.ps1`: preserved Live-mode guard.
- `tests/windowsRestrictedRehearsal.unit.test.mjs`: supervisor and observer regressions.
- `tests/restrictedFirebaseCredentialLauncher.unit.test.mjs`: Live tests assert fail-closed behavior.

## Remaining Blockers

1. Evidence directory must be privileged-created and ACL-validated.
2. Restricted negative-write access must pass in the actual restricted session.
3. Owner/restricted process observation must pass with an actual PID and UUID run binding.
4. The supervisor still observes a separately started process; it does not broker cross-session credentials.
5. Real named-pipe, credential, cleanup and live Firebase integration remain outside current authorization.
6. PostgreSQL 5432/5433 isolation and rehearsal database opt-in remain separately gated.

## GO/NO-GO

**NO-GO for live execution and NO-GO for manual synthetic verification until the administrator creates and ACL-validates the evidence directory and the user provides the separate restricted-session participation.**

**GO for continuing offline development, synthetic tests and application build validation.**
