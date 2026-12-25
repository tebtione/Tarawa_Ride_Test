# Windows Restricted-Rehearsal Preflight Report

Date: 2026-12-25

## Recommendation

### Local synthetic restricted-process rehearsal

**NO-GO until explicit operator approval** for creating or changing the proposed evidence directory and launching the restricted process.

The implementation is ready and offline tests are green. The separate Windows process launch and effective NTFS identity checks have not been performed because no approval or ACL change was authorized.

### Live Firebase execution

**NO-GO.**

Synthetic rehearsal evidence is not live Firebase authorization evidence.

## Phase A - Preflight Findings

### Latest Report Integrity

- File: `PROTECTED_ARTIFACT_AND_ISOLATION_READINESS_REPORT.md`
- Expected SHA-256: `8A0D30880CAE1E06D18E8125FC95A71C6BA99D77D8CF26D005DDE665D78A3E7F`
- Actual SHA-256: `8A0D30880CAE1E06D18E8125FC95A71C6BA99D77D8CF26D005DDE665D78A3E7F`
- Result: **MATCH**

### Git and Worktree

Existing application modifications and migrations remain in place. The previous dirty worktree was not reverted.

The protected test `tests/rehearsalAuthentication.test.mjs` remains untracked. It has no tracked Git baseline or repository-provided expected hash.

No protected file was opened, decrypted, copied, restored or modified.

### Protected-Artifact Access

Protected file metadata returned:

```text
PROTECTED_ARTIFACT_ACCESS=DENIED_EXPECTED_ISOLATION_BOUNDARY
```

The denial is consistent with the documented restricted-owner separation policy. It is not evidence that the file is corrupt or stale.

No credential-file hash can be established without separately approved restricted/administrator access. No credential value was exposed.

### Skipped Security Check

- Test: `isolated project-scoped Firebase authentication and migrations`
- File: `tests/authentication.test.mjs`
- Condition: `RUN_ISOLATED_AUTH_TESTS !== '1'`
- Result: **SKIPPED**
- Reason: this opt-in test creates an isolated PostgreSQL database and is outside the current strict restrictions.

This is a deliberately excluded database/Firebase integration test, not a passing database-security result.

### Restricted Account

Read-only local account inspection:

- Name: `TRRehearsal`
- Account name form: `SALUT\TRRehearsal`
- SID: `S-1-5-21-2370088039-1672668210-2177582017-1004`
- Enabled: `true`
- Password required: `true`
- Password may be changed: `false`
- Description: `Restricted rehearsal runner`

No membership in a common local group containing `TRRehearsal` was found. This is not a complete effective-membership review, and it does not replace ACL effective-access verification.

### Directory and ACL Findings

Read-only findings:

| Path | Finding |
|---|---|
| `C:\` | Owner `NT SERVICE\TrustedInstaller`, protected DACL, inheritance present |
| `C:\Users` | Owner `NT AUTHORITY\SYSTEM`, protected DACL |
| `C:\TarawaRehearsal` | Owner execution context received access denied |
| `C:\TarawaRehearsal\work` | Owner execution context received access denied |
| `C:\TarawaRehearsal\evidence` | Not found |
| `C:\Users\TRRehearsal` | Owner execution context received access denied |

The evidence directory is proposed only. It currently does not exist and must not be created without explicit approval.

## Phase B - Controlled Synthetic Rehearsal Design

### Added Rehearsal Probe

File: `WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1`

The probe:

- requires `SALUT\TRRehearsal`;
- requires profile `C:\Users\TRRehearsal`;
- rejects common credential/runtime override variables;
- accepts a UUIDv4 run ID;
- optionally holds the process open for a bounded 0-60-second observation period;
- reports process ID, SID, identity, UTC start/completion timestamps and synthetic exit status;
- optionally performs only a metadata/open check against one synthetic owner marker;
- never reads marker contents;
- never writes evidence;
- never requests Firebase credentials or makes Firebase calls;
- never starts the application or touches PostgreSQL.

The process also emits:

```text
SYNTHETIC_CHILD_PRECHECK=<JSON>
SYNTHETIC_CHILD_COMPLETED=<JSON>
```

Child-reported identity is not sufficient evidence. The owner operator must independently resolve the process SID and identity from Windows process metadata.

### Synthetic Evidence Rules

- Synthetic evidence is tagged `OFFLINE_SYNTHETIC_ONLY`.
- It must not contain a credential, token or password field.
- UUID run IDs cannot be reused.
- Incomplete, interrupted or corrupted evidence remains unaccepted.
- Cleanup failures remain `PENDING_CLEANUP`.
- Committed synthetic evidence is not live Firebase authorization evidence.

### Least-Privilege Evidence Design

Proposed directory:

```text
C:\TarawaRehearsal\evidence
```

Proposed design:

- ordinary directory;
- no reparse point;
- protected DACL;
- owner `SALUT\tebak` with full control;
- `NT AUTHORITY\SYSTEM` full control;
- approved administrators full control;
- `SALUT\TRRehearsal` denied write and modify access;
- no `Everyone`, `BUILTIN\Users` or broad authenticated-user allow rule;
- restricted process has no operational evidence-write permission;
- owner-side supervisor performs final evidence persistence;
- synthetic probes emit stdout only, then stop.

This design is a proposal. It must be confirmed by effective-access review, including inherited rules and parent traversal.

## Phase C - Manual Operator Commands

No command below authorizes or performs live Firebase or database execution.

### Command 1 - Read-only report and account verification

**Account:** owner `SALUT\tebak`

**Administrator:** not required

**What it changes:** nothing

```powershell
Get-FileHash .\PROTECTED_ARTIFACT_AND_ISOLATION_READINESS_REPORT.md -Algorithm SHA256
Get-LocalUser -Name 'TRRehearsal' |
    Select-Object Name,Enabled,PasswordRequired,PasswordLastSet,LastLogon,SID,Description
```

**Expected output:** report hash matches `8A0D30880CAE1E06D18E8125FC95A71C6BA99D77D8CF26D005DDE665D78A3E7F`; account exists and is enabled.

**Reverse:** none.

### Command 2 - Read-only ownership and ACL preflight

**Account:** owner `SALUT\tebak` or approved elevated reviewer

**Administrator:** elevated only if access is denied or effective-access tools require it

**What it changes:** nothing

```powershell
foreach ($p in @(
    'C:\',
    'C:\Users',
    'C:\TarawaRehearsal',
    'C:\TarawaRehearsal\work',
    'C:\TarawaRehearsal\evidence',
    'C:\Users\TRRehearsal'
)) {
    try {
        $i = Get-Item -LiteralPath $p -Force -ErrorAction Stop
        $acl = Get-Acl -LiteralPath $p -ErrorAction Stop
        [pscustomobject]@{
            Path = $p
            Exists = $true
            Container = $i.PSIsContainer
            Reparse = [bool]($i.Attributes -band [IO.FileAttributes]::ReparsePoint)
            Owner = $acl.Owner
            Protected = $acl.AreAccessRulesProtected
            Rules = $acl.Access
        }
    } catch {
        [pscustomobject]@{Path=$p;Status=$_.Exception.GetType().Name}
    }
}
```

**Expected output:** exact directory existence, owner, protected status and rules. Any `UnauthorizedAccessException` is inconclusive for owner-side ACL inspection and is not a pass.

**Reverse:** none.

### Command 3 - Restricted identity and environment preflight

**Account:** existing `SALUT\TRRehearsal` interactive session

**Administrator:** no

**What it changes:** nothing

```powershell
if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal' -or
    $env:USERPROFILE -ine 'C:\Users\TRRehearsal') {
    throw 'Wrong restricted identity or profile.'
}

foreach ($name in @(
    'GOOGLE_APPLICATION_CREDENTIALS',
    'GOOGLE_OAUTH_ACCESS_TOKEN',
    'REHEARSAL_FIREBASE_ACCESS_TOKEN',
    'FIREBASE_CONFIG'
)) {
    if ([Environment]::GetEnvironmentVariable($name, 'Process')) {
        "$name=PRESENT"
    } else {
        "$name=ABSENT"
    }
}
'RESTRICTED_PREFLIGHT=PASS'
```

**Expected output:** identity/profile pass and all four variables absent.

**Reverse:** none.

### Command 4 - Launch credential-free synthetic probe

**Account:** existing `SALUT\TRRehearsal` interactive session

**Administrator:** no

**What it changes:** no files, credentials or services; starts one `pwsh.exe` probe for at most 60 seconds

Run only after explicit approval:

```powershell
$runId = [guid]::NewGuid().ToString()
& 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1' `
    -RunId $runId `
    -ObservationSeconds 30
```

**Expected output:** `SYNTHETIC_CHILD_PRECHECK=<JSON>` followed by `SYNTHETIC_CHILD_COMPLETED=<JSON>`. Values must be synthetic-only and report identity `SALUT\TRRehearsal`.

**Reverse:** wait for the probe to exit. Do not terminate unrelated processes. It creates no evidence artifact.

### Command 5 - Independently verify running process identity

**Account:** owner `SALUT\tebak`

**Administrator:** use elevated PowerShell only if the owner session cannot resolve process owner

**What it changes:** nothing

After capturing the precheck PID, replace `REPLACE_WITH_PID`:

```powershell
$pid = REPLACE_WITH_PID
$p = Get-CimInstance Win32_Process -Filter "ProcessId=$pid" -ErrorAction Stop
$owner = Invoke-CimMethod -InputObject $p -MethodName GetOwnerSid

[pscustomobject]@{
    ProcessId = $p.ProcessId
    Name = $p.Name
    CommandLine = $p.CommandLine
    OwnerSid = $owner.Sid
    OwnerResult = $owner.ReturnValue
} | ConvertTo-Json -Compress
```

**Expected output:** process name `pwsh.exe` and owner SID `S-1-5-21-2370088039-1672668210-2177582017-1004`.

Do not print or copy process command-line arguments if they unexpectedly contain sensitive data.

**Reverse:** none.

### Command 6 - Proposed evidence-directory ACL change

**Account:** approved administrator

**Administrator:** required

**What it changes:** creates `C:\TarawaRehearsal\evidence` only if approved and absent; replaces the directory DACL with protected owner-only read/write rules

**STOP:** this command is not authorized by this report.

```powershell
$p = 'C:\TarawaRehearsal\evidence'
if (Test-Path -LiteralPath $p) { throw 'Evidence directory already exists; stop and review.' }
$d = New-Item -ItemType Directory -Path $p -Force
$acl = [Security.AccessControl.DirectorySecurity]::new()
$acl.SetAccessRuleProtection($true, $false)
$acl.SetOwner([Security.Principal.NTAccount]::new('SALUT\tebak'))

$owner = [Security.Principal.NTAccount]::new('SALUT\tebak').Translate([Security.Principal.SecurityIdentifier])
$system = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')
$admins = [Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
$restricted = [Security.Principal.NTAccount]::new('SALUT\TRRehearsal').Translate([Security.Principal.SecurityIdentifier])

foreach ($sid in @($owner, $system, $admins)) {
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
        $sid,
        [Security.AccessControl.FileSystemRights]::FullControl,
        [Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit,
        [Security.AccessControl.PropagationFlags]::None,
        [Security.AccessControl.AccessControlType]::Allow
    ))
}
$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
    $restricted,
    [Security.AccessControl.FileSystemRights]::FullControl,
    [Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit,
    [Security.AccessControl.PropagationFlags]::None,
    [Security.AccessControl.AccessControlType]::Deny
))
Set-Acl -LiteralPath $p -AclObject $acl
```

**Expected output:** command succeeds silently. The DACL must show protected inheritance, owner/SYSTEM/Administrators allow rules and `TRRehearsal` deny rule. Effective-access review is still required.

**Reverse:** if it is newly created and empty and approval is withdrawn:

```powershell
$p = 'C:\TarawaRehearsal\evidence'
if (-not (Test-Path -LiteralPath $p)) { return }
if (@(Get-ChildItem -LiteralPath $p -Force -ErrorAction Stop).Count -ne 0) {
    throw 'Evidence directory is not empty; preserve evidence and do not delete it.'
}
Remove-Item -LiteralPath $p -ErrorAction Stop
```

Do not reverse or delete while evidence may exist. If restoration of preexisting ACL state is later required, preserve the original ACL export and restore it through a separately reviewed administrator procedure.

### Command 7 - Synthetic owner-marker isolation test

**Account:** owner creates the marker; restricted account performs only the open test

**Administrator:** owner marker creation requires owner or approved administrator write access to the approved synthetic location

**What it changes:** creates then deletes one exact synthetic text marker

The owner creates:

```powershell
$marker = 'C:\TarawaRehearsal\synthetic-owner-marker-' +
    [guid]::NewGuid().ToString('N') + '.txt'
[IO.File]::WriteAllText($marker, 'OFFLINE_SYNTHETIC_OWNER_MARKER')
$marker
```

Do not print the marker contents or its basename unless required for the separate restricted test.

The restricted process runs the probe with the exact marker path:

```powershell
$marker = 'REPLACE_WITH_MARKER_BASENAME_PATH'
& 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1' `
    -RunId 'REPLACE_WITH_UUID' `
    -ObservationSeconds 0 `
    -OwnerMarkerPath $marker
```

**Expected output:** `ownerMarkerStatus=DENIED` and probe success. Successful open is a failure.

Owner cleanup:

```powershell
$marker = 'REPLACE_WITH_EXACT_MARKER_PATH'
Remove-Item -LiteralPath $marker -Force -ErrorAction Stop
if (Test-Path -LiteralPath $marker) { throw 'Marker cleanup failed.' }
'SYNTHETIC_MARKER_CLEANUP=PASS'
```

**Reverse:** exact marker removal only.

### Command 8 - Cleanup verification

**Account:** owner and restricted reviewer

**Administrator:** no, unless process metadata access requires elevation

**What it changes:** no files or processes; verifies probe and marker cleanup

```powershell
$completed = Get-CimInstance Win32_Process -Filter "Name='pwsh.exe'" |
    Where-Object { $_.ProcessId -eq REPLACE_WITH_PID }
if ($completed) { 'VERIFIER_PROCESS=REMAINING' } else { 'VERIFIER_PROCESS=CLEAR' }

$marker = 'REPLACE_WITH_EXACT_MARKER_PATH'
if (Test-Path -LiteralPath $marker) { 'MARKER=CLEAR_FAILURE' } else { 'MARKER=CLEAR' }
```

**Expected output:** `VERIFIER_PROCESS=CLEAR` and `MARKER=CLEAR`.

**Reverse:** none.

## Phase D - Verification Results

### Final Offline Results

| Check | Result |
|---|---|
| Supervisor and rehearsal synthetic suite | 15 passed, 0 failed |
| Applicable offline suite | 139 passed, 1 skipped, 0 failed |
| TypeScript `npm run lint` | passed |
| Offline `npm run build` | passed |
| PowerShell syntax | both rehearsal and ACL scripts parsed successfully |
| Latest readiness-report hash | matched |
| Protected credential file | not read or hashed; owner access denied |
| Live restricted process launch | not performed |
| NTFS effective-access live verification | not performed |

The applicable suite excludes only `tests/rehearsalAuthentication.test.mjs`, not because the test was disabled, but because the owner context cannot access the protected credential artifact.

The suite contains the opt-in `RUN_ISOLATED_AUTH_TESTS` test as one skipped test.

### Hashes

| File | SHA-256 |
|---|---|
| `PROTECTED_ARTIFACT_AND_ISOLATION_READINESS_REPORT.md` | `8A0D30880CAE1E06D18E8125FC95A71C6BA99D77D8CF26D005DDE665D78A3E7F` |
| `WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1` | `4D006A953C8ADA3490076D6A0C876AFBD350166B2438F4864B452EA7472959C8` |
| `tests/windowsRestrictedRehearsal.unit.test.mjs` | `94A7006BB234BC0AB5F886367004A8ECD8C289097B973267CA906E9F32EF774D` |
| `CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs` | `F8D269DD0933AE020ABFD88E918F2B1930C277DDC9B4E9C825F6A348E2417348` |
| `tests/ownerSideSupervisor.unit.test.mjs` | `1BA348354FBBB82D38622E2B37ACAF57DB2362177F6628157CF1C67ED06ECBF9` |
| `OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1` | `1DEC346219BBEDD630E394848F4085EFA5BEAD6ED315A74A22A1D625514677AF` |
| `OWNER_SIDE_SUPERVISOR_COMPLETION_REPORT.md` | `DE85FB05F39D9FFF055F5135245B02367E43412830625E039A56ECDE7FDBB204` |
| `tests/rehearsalAuthentication.test.mjs` | `44AD3635B7B765E0DF128A7E51FE0AB8048EAB3209AD61A40A9672B1E19E79D4` |

The owner-side supervisor completion report hash is recorded above.

## Remaining Blockers

1. Explicit approval for evidence-directory creation and ACL modification.
2. Restricted interactive-session execution of the synthetic probe.
3. Independent owner-side process-SID verification.
4. Effective NTFS access verification for owner, restricted, administrators and untrusted groups.
5. Owner-marker and synthetic cleanup verification.
6. Protected rehearsal password-file approved integrity baseline.
7. Any opt-in isolated PostgreSQL/Firebase test remains excluded.

## Required Approvals

Approval is required before:

- creating or changing `C:\TarawaRehearsal\evidence`;
- changing Windows ACLs;
- launching the restricted process;
- creating or deleting the synthetic owner marker;
- running the protected rehearsal database test;
- any live Firebase request or application startup.

No account or permission change is required for the read-only and synthetic probe portions.

## GO/NO-GO

### Local synthetic rehearsal

**NO-GO until the evidence directory is approved, current ACL/effective access is established, and explicit approval is given to launch the credential-free probe.**

It is expected to become GO for the synthetic rehearsal only after successful:

- exact restricted identity/profile check;
- owner-independent process SID check;
- synthetic marker denial;
- no credential override variables;
- bounded process completion;
- process cleanup;
- evidence-directory negative-access test;
- interrupted and corrupted evidence rejection.

### Live Firebase execution

**NO-GO.**

Offline and synthetic success does not establish live credential isolation or authorization.
