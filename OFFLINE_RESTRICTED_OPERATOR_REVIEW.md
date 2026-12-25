# Offline Restricted Operator Review

This procedure does not authorize or execute the Firebase launcher. Do not request tokens, inspect credential contents, change ACLs, start services, or connect to a database. Stop on any inconclusive or unexpected result. An authorized reviewer must choose the evidence directory and approved unprivileged test identity before starting. The example directory must already exist; do not create it or alter its ACL under this procedure.

Record only UTC time, account identity, reviewed ACL principals and permissions, probe basename, and the sanitized status lines in an already approved, access-controlled operator review record. Do not use unrestricted transcripts. ACL metadata and account names are sensitive operational information; keep the review record protected.

## 1. ACL review and restricted write

In PowerShell 7.5 or later running as `SALUT\TRRehearsal`, inspect the ACL. Have an authorized reviewer assess the owner, all explicit and inherited allow/deny rules, group membership and effective access, including parent-directory traversal and reparse points. The output alone is not an effective-access verdict. Stop if unexpected access is possible. No ACL is changed.

```powershell
if ($PSVersionTable.PSVersion -lt [version]'7.5' -or
    [Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal') {
    throw 'Wrong identity or PowerShell version.'
}
$evidenceDir = 'C:\TarawaRehearsal\evidence'
$item = Get-Item -LiteralPath $evidenceDir -Force -ErrorAction Stop
if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Evidence destination is not an ordinary directory.'
}
$acl = Get-Acl -LiteralPath $evidenceDir -ErrorAction Stop
"CHECK_UTC=$([DateTime]::UtcNow.ToString('o'))"
"IDENTITY=$([Security.Principal.WindowsIdentity]::GetCurrent().Name)"
$acl | Select-Object Owner, AreAccessRulesProtected | Format-List
$acl.Access | Select-Object IdentityReference, AccessControlType, FileSystemRights, InheritanceFlags, PropagationFlags, IsInherited | Format-Table -AutoSize
```

Only after ACL review, in the same restricted terminal create a nonsecret probe. Give the basename, not credentials, to the reviewer for the negative-access test. Do not leave the probe indefinitely.

```powershell
if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal') { throw 'Wrong identity.' }
$evidenceDir = 'C:\TarawaRehearsal\evidence'
$probeName = 'offline-acl-probe-' + [guid]::NewGuid().ToString('N') + '.tmp'
$probePath = Join-Path $evidenceDir $probeName
"PROBE_BASENAME=$probeName"
$stream = $null
try {
    $stream = [IO.File]::Open($probePath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    $bytes = [Text.Encoding]::ASCII.GetBytes('OFFLINE_SYNTHETIC_PROBE')
    $stream.Write($bytes, 0, $bytes.Length)
    $stream.Flush($true)
    'RESTRICTED_WRITE=PASS'
} catch {
    'RESTRICTED_WRITE=BLOCKED'
    throw 'Stop and have the reviewer inspect the destination.'
} finally {
    if ($stream) { $stream.Dispose() }
}
```

## 2. Negative-access tests

In a separate PowerShell terminal genuinely running under the reviewer-selected **unprivileged identity**, not the owner, administrator, SYSTEM, or restricted identity, replace the basename with the one above. This attempts only to open the synthetic probe; it does not read the file. `DENIED` is the expected result. Missing paths, sharing errors and other errors are inconclusive. Do not impersonate an account without authorization.

```powershell
$name = [Security.Principal.WindowsIdentity]::GetCurrent().Name
if ($name -iin @('SALUT\TRRehearsal', 'SALUT\tebak', 'NT AUTHORITY\SYSTEM')) { throw 'Use the approved unprivileged test identity.' }
$probeName = 'REPLACE-WITH-PROBE-BASENAME.tmp'
if ($probeName -cnotmatch '^offline-acl-probe-[0-9a-f]{32}\.tmp$') { throw 'Invalid probe basename.' }
$path = Join-Path 'C:\TarawaRehearsal\evidence' $probeName
$stream = $null
try {
    $stream = [IO.File]::Open($path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
    'UNPRIVILEGED_EVIDENCE_ACCESS=ALLOWED'
} catch [UnauthorizedAccessException] {
    'UNPRIVILEGED_EVIDENCE_ACCESS=DENIED'
} catch {
    'UNPRIVILEGED_EVIDENCE_ACCESS=INCONCLUSIVE'
} finally {
    if ($stream) { $stream.Dispose() }
}
```

The reviewer must establish that the chosen identity is not privileged or a member of an allowed group, and repeat for each relevant untrusted identity or group. One denial does not prove universal denial. In that same unprivileged terminal, also run the owner-artifact open test below; it does not depend on the restricted identity. For any other known protected credential artifact, the reviewer must separately approve its exact path before a metadata-only open test.

In both the **restricted** terminal and the approved **unprivileged** terminal, test opening the known owner credential artifacts without reading their contents. Denial is expected; absence and other errors are inconclusive. The operator must independently confirm the paths identify the intended artifacts.

```powershell
"TEST_IDENTITY=$([Security.Principal.WindowsIdentity]::GetCurrent().Name)"
$paths = @(
    'C:\Users\tebak\AppData\Roaming\gcloud\application_default_credentials.json',
    'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\.env'
)
foreach ($path in $paths) {
    $stream = $null
    try {
        $stream = [IO.File]::Open($path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
        'OWNER_ARTIFACT_ACCESS=ALLOWED'
    } catch [UnauthorizedAccessException] {
        'OWNER_ARTIFACT_ACCESS=DENIED'
    } catch {
        'OWNER_ARTIFACT_ACCESS=INCONCLUSIVE'
    } finally {
        if ($stream) { $stream.Dispose() }
    }
}
```

## 3. Restricted environment and cleanup

In the restricted terminal, check only presence of common credential override variables and the default ADC path, without printing values or reading files. These checks do not prove that the entire environment, other credential stores or inherited handles are clean. The reviewer must inspect relevant process creation and profile access controls separately.

```powershell
if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal') { throw 'Wrong identity.' }
foreach ($name in @('GOOGLE_APPLICATION_CREDENTIALS', 'GOOGLE_OAUTH_ACCESS_TOKEN', 'REHEARSAL_FIREBASE_ACCESS_TOKEN')) {
    if ([Environment]::GetEnvironmentVariable($name, 'Process')) { "$name=PRESENT" } else { "$name=ABSENT" }
}
$adc = Join-Path $env:APPDATA 'gcloud\application_default_credentials.json'
try {
    [void][IO.File]::GetAttributes($adc)
    'RESTRICTED_DEFAULT_ADC=PRESENT'
} catch [IO.FileNotFoundException] {
    'RESTRICTED_DEFAULT_ADC=ABSENT'
} catch [IO.DirectoryNotFoundException] {
    'RESTRICTED_DEFAULT_ADC=ABSENT'
} catch {
    'RESTRICTED_DEFAULT_ADC=INCONCLUSIVE'
}
```

After the negative-access test, in the restricted terminal remove **only the exact probe created above**. If using a new terminal, set `$probeName` to the recorded basename first. Do not delete other files or processes.

```powershell
if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal') { throw 'Wrong identity.' }
if ($probeName -cnotmatch '^offline-acl-probe-[0-9a-f]{32}\.tmp$') { throw 'Invalid probe basename.' }
$probePath = Join-Path 'C:\TarawaRehearsal\evidence' $probeName
try {
    Remove-Item -LiteralPath $probePath -ErrorAction Stop
    if (Test-Path -LiteralPath $probePath -ErrorAction Stop) { throw 'Probe still exists.' }
    'SYNTHETIC_PROBE_CLEANUP=PASS'
} catch {
    'SYNTHETIC_PROBE_CLEANUP=INCONCLUSIVE'
}
```

An authorized reviewer must also independently verify approved short-lived impersonation, owner credential separation, pipe peer ACL/identity checks, inherited handles, credential locations, and process/pipe cleanup. Source review and synthetic checks do not establish live credential isolation, managed-memory erasure, or the absence of unknown artifacts. Do not issue a credential for this review.

## 4. Candidate persistence review and boundary

The separate `CANDIDATE_RESTRICTED_LOOKUP_OFFLINE.mjs` is an offline-only synthetic state-machine candidate. Its tests use mocked sender, receiver, cleanup and filesystem failures; they never execute the existing launcher or contact Firebase. Review the candidate and `tests/candidateRestrictedLookupOffline.unit.test.mjs` together. The original `MANUAL_TRREHEARSAL_PIPE_CHECK.ps1` remains unchanged.

The candidate exclusively creates a per-run `.claim`, stages the checksummed allowlisted record under a `.pending` directory, flushes the file, and atomically renames that directory to `.committed`. Only a `.committed` directory with exactly one valid `evidence.json`, matching run ID, approved synthetic identity/project/operation, success statuses, cleanup findings and payload checksum is interpreted as `COMMITTED`. Stale claims prevent run-ID reuse. Pending directories and malformed or tampered records are `INCOMPLETE`; failed independent cleanup is `PENDING_CLEANUP`. The cleanup fields separately report credential artifacts, verifier processes and named pipes as clear, and require the run claim to be marked `RETAINED_TOMBSTONE`; the tombstone is intentionally retained to prevent run-ID reuse and is not represented as a deleted artifact. A failed staging cleanup also returns `PENDING_CLEANUP` and leaves the pending artifact for authorized inspection.

If interruption occurs before rename, no committed record is accepted. If interruption is observed after the atomic rename, recovery validates the committed directory and returns `COMMITTED`; the durable commit point occurred before the interruption was observed. This is not a successful report from an interrupted transaction. Recovery does not promote or repair pending data. The tests cover process-level interruption and injected filesystem failures, not power-loss durability, Windows filesystem/ACL guarantees, malicious concurrent writers with the same restricted identity, actual Windows identity, actual Firebase outcome provenance, or independent live cleanup. A committed record may remain after the caller loses its response; operators must query recovery by run ID rather than rerun that ID.

This candidate is **not integrated with the existing launcher and must not be used for live execution**. The candidate's identity and outcomes are synthetic values; its cleanup callback is mocked. The persistence protocol is not a substitute for protected evidence-directory ACL review, independently authenticated sender/receiver evidence, an independent restricted-side cleanup attestation, or a separately reviewed live integration. Do not treat `COMMITTED` from this offline harness as Firebase execution evidence.

After operator review, independently run the offline tests and TypeScript check. Any later live operation requires separate explicit authorization identifying the reviewed launcher and its exact hash, restricted identity, test project and one read-only operation. No preflight result authorizes execution.