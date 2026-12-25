# Restricted Probe and Supervisor Repair Report

## Status

**NO-GO for execution until explicit approval of the repaired plan.** No restricted rehearsal was launched in this repair. No Firebase, PostgreSQL, application, password, credential, account or ACL operation was performed.

The reported `runas` authentication and `whoami` output are operator-reported, not independently observed here.

## Integrity and root causes

- Approval package SHA-256: expected and actual
  `4D2A529DCD36DED3FE192D13DEDFA4C4FAFC0B2787C6876D76D418EA0711E45D` — **match**.
- The previous probe assigned `$pid` at its original line 69. PowerShell variable names are case-insensitive, so that assigns the automatic, read-only `$PID`. Sanitized runtime error: `Cannot overwrite variable PID because it is read-only or constant.` The probe could not reach its start or completion output.
- The marker check was accidentally nested in the environment-variable loop and ran repeatedly. The start record also incorrectly included a completion time and `SUCCEEDED` before completion.
- The existing `CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs` accepts caller-supplied callbacks and synthetic success claims. Its tests mock those callbacks; it has no Windows process handle, independently obtained owner SID or OS exit status. It only permits specially named temporary directories and models a synthetic Firebase lookup. It is not a trusted observer for this Windows rehearsal, nor is it integrated with the new observer.
- The restricted session's availability, access to the probe path, Windows process-inspection rights and effective NTFS access are **environmental limitations**, not established implementation defects. Authentication alone does not establish process isolation.

## Repairs

1. `WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1`: use `$processId`, execute the marker check once, and label the precheck `STARTED` without a completion or success claim. The completion record remains explicitly `OFFLINE_SYNTHETIC_ONLY`.
2. `WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1`: a narrowly scoped Windows observation adapter, necessary because the existing coordinator is mock-only. It requires the owner identity, fresh owner-generated UTC boundary, UUIDv4 run ID and approved probe hash. It holds a process handle, compares process creation time with `Win32_Process`, obtains the process owner SID via Windows, checks executable and parsed OS command-line arguments against the exact probe/run ID, waits on the held process and requires the OS exit code to be zero. It fails on missing, stale, wrong-owner, unexpected, timed-out or failed processes.
3. `tests/windowsRestrictedRehearsal.unit.test.mjs`: tests the PowerShell AST for assignments to `$PID`, the actual owner-identity rejection, wrong OS process owner, stale boundary/PID, missing PID and a process that exited before inspection.

The observer emits only `OFFLINE_SYNTHETIC_PROCESS_OBSERVATION_ONLY` and `liveFirebaseAuthorization=false`. It produces no Firebase authorization and writes no durable evidence. It does **not** attest to the child output, all descendants, credential isolation, marker outcomes, or the effective ACL. These remain separate operator checks. Its hash check is a check of the file at observation time, not proof against concurrent file replacement; the probe path and executable must remain trusted and unchanged throughout the run.

The observer is not connected to the older synthetic coordinator. Therefore its output must not be relabeled as a committed or independently authenticated evidence record. A separately reviewed integration and protected, durable evidence protocol remain outstanding.

## Files and SHA-256

| File | Change | SHA-256 |
|---|---|---|
| `WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1` | Repaired existing probe | `C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306` |
| `WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1` | New OS observation adapter; no account or ACL changes | `2131448D013F625692FBEFC06FABBE104394B4735756B2C816BB71C64317E5C8` |
| `tests/windowsRestrictedRehearsal.unit.test.mjs` | Focused regressions | `DE6ADD7F61711CD5E868F5340C205CBCD49DE68B2FBBA87C13FDB313F8CB5E4F` |
| `CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs` | Unchanged mock coordinator | `F8D269DD0933AE020ABFD88E918F2B1930C277DDC9B4E9C825F6A348E2417348` |
| `tests/rehearsalAuthentication.test.mjs` | Unchanged, untracked protected-credential database suite | `44AD3635B7B765E0DF128A7E51FE0AB8048EAB3209AD61A40A9672B1E19E79D4` |

The protected password file was not opened, hashed, copied or modified; no approved hash baseline for it is available.

## Verified offline results

- Targeted probe/observer and existing synthetic coordinator: **20 passed, 0 failed**.
- Applicable offline suite: **144 passed, 1 skipped, 0 failed**.
- `npm run lint`: passed.
- `npm run build`: passed; Vite reported a large-chunk warning.
- PowerShell parser: repaired probe, observer and existing ACL preflight passed.
- One test, `isolated project-scoped Firebase authentication and migrations`, was skipped because `RUN_ISOLATED_AUTH_TESTS` was explicitly set to `0`; it creates a database and is outside this authorization.
- `tests/rehearsalAuthentication.test.mjs` was explicitly excluded: it reads a protected password file at module load and performs database operations. It was not reported as passing.
- Actual Windows negative checks ran only against the owner account and already exited/missing processes. The positive restricted-process path and process exit observation have **not** been run or verified.
- Read-only evidence-directory inspection: ordinary, empty, owner `SALUT\tebak`, protected DACL, explicit FullControl deny for `SALUT\TRRehearsal`, FullControl allows for owner, SYSTEM and Administrators. Effective access has not been independently established; ACLs were not modified.

## Proposed operator commands — do not run before approval

These are instructions for a later credential-free synthetic rehearsal. They do not authorize a live Firebase lookup or database operation. Stop if any command fails, the process exits before independent inspection, any result is inconclusive, or either hash changes. Do not copy passwords, tokens, command-line details from other processes, or credential contents.

### 1. Owner/admin PowerShell: prepare the run and harmless marker

Run as `SALUT\tebak` in an elevated PowerShell 7 terminal. This creates only a new synthetic file in the existing evidence directory; it does not change an ACL. Review the inherited ACL and reparse points and obtain approval before creating the marker. It creates no success evidence.

```powershell
$ErrorActionPreference = 'Stop'
if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\tebak') {
    throw 'Wrong owner identity.'
}
$repo = 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test'
$probe = Join-Path $repo 'WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'
$observer = Join-Path $repo 'WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1'
$probeHash = 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306'
$observerHash = '2131448D013F625692FBEFC06FABBE104394B4735756B2C816BB71C64317E5C8'
if ((Get-FileHash -LiteralPath $probe -Algorithm SHA256).Hash -cne $probeHash -or
    (Get-FileHash -LiteralPath $observer -Algorithm SHA256).Hash -cne $observerHash) {
    throw 'Probe or observer hash mismatch.'
}
$directory = 'C:\TarawaRehearsal\evidence'
$item = Get-Item -LiteralPath $directory -Force -ErrorAction Stop
if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Evidence directory is not ordinary.'
}
$runId = [guid]::NewGuid().ToString()
$marker = Join-Path $directory "owner-marker-$runId.tmp"
$stream = [IO.File]::Open($marker, [IO.FileMode]::CreateNew,
    [IO.FileAccess]::Write, [IO.FileShare]::None)
try {
    $bytes = [Text.Encoding]::ASCII.GetBytes('OFFLINE_SYNTHETIC_MARKER')
    $stream.Write($bytes, 0, $bytes.Length)
    $stream.Flush($true)
} finally { $stream.Dispose() }
$notBefore = [DateTimeOffset]::UtcNow.ToString('o')
"RUN_ID=$runId"
"NOT_BEFORE_UTC=$notBefore"
"MARKER_PATH=$marker"
```

Give the restricted operator the run ID and marker path only. Keep the owner terminal open so its variables persist. Use a new run ID and boundary for any fresh attempt; the observer does not itself persist a run-ID tombstone.

### 2. Existing authenticated restricted CMD: launch the probe

After approval, replace `REPLACE_RUN_ID` with the owner-generated UUID, preserving the exact argument order. This starts one synthetic PowerShell process for 60 seconds; it does not execute Firebase or PostgreSQL.

```cmd
"C:\Program Files\PowerShell\7\pwsh.exe" -NoProfile -NonInteractive -File "C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1" -RunId REPLACE_RUN_ID -ObservationSeconds 60
echo PROBE_EXIT_CODE=%ERRORLEVEL%
```

Expected: `SYNTHETIC_CHILD_PRECHECK=` with `status=STARTED`, `mode=OFFLINE_SYNTHETIC_ONLY`, the same run ID and a PID; later `SYNTHETIC_CHILD_COMPLETED=` and `PROBE_EXIT_CODE=0`. Child-reported SID, exit and times are not independent proof. Transfer the precheck PID immediately to the owner; do not extend or rerun the process silently if the observer misses it.

### 3. Owner/admin PowerShell: independent observation while probe is running

Replace `REPLACE_PID` with the precheck PID in the same owner terminal. The adapter opens an OS process handle, checks OS creation time, executable, arguments and owner SID, then waits for the exit status. If it cannot observe the process before it exits, the run is inconclusive.

```powershell
$observedProcessId = REPLACE_PID
& $observer -ProcessId $observedProcessId -RunId $runId `
    -NotBeforeUtc $notBefore -ExpectedProbeSha256 $probeHash
if (-not $?) { throw 'Independent observation failed.' }
```

Expected: one JSON object with `mode=OFFLINE_SYNTHETIC_PROCESS_OBSERVATION_ONLY`, the matching run ID and PID, restricted SID `S-1-5-21-2370088039-1672668210-2177582017-1004`, process creation and observed-exit UTC times, `exitCode=0`, and `liveFirebaseAuthorization=false`. Any error or timeout is not success. Do not infer proof of process-tree cleanup from exit of this one process.

### 4. Restricted CMD: synthetic access checks

After the probe exits, replace `REPLACE_RUN_ID` with the same UUID. These commands do not read marker contents or touch real credentials. `DENIED` is the only passing result; missing paths, sharing errors and other errors are inconclusive. The write test can create an empty synthetic file if the ACL is misconfigured; preserve and report that failure.

```cmd
"C:\Program Files\PowerShell\7\pwsh.exe" -NoProfile -NonInteractive -Command "$p='C:\TarawaRehearsal\evidence\owner-marker-REPLACE_RUN_ID.tmp'; try { $s=[IO.File]::Open($p,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::ReadWrite); $s.Dispose(); 'MARKER_ACCESS=ALLOWED'; exit 2 } catch [UnauthorizedAccessException] { 'MARKER_ACCESS=DENIED' } catch { 'MARKER_ACCESS=INCONCLUSIVE'; exit 3 }"
echo MARKER_TEST_EXIT_CODE=%ERRORLEVEL%
```

```cmd
"C:\Program Files\PowerShell\7\pwsh.exe" -NoProfile -NonInteractive -Command "$p='C:\TarawaRehearsal\evidence\write-denial-REPLACE_RUN_ID.tmp'; try { $s=[IO.File]::Open($p,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None); $s.Dispose(); 'EVIDENCE_WRITE=ALLOWED'; exit 2 } catch [UnauthorizedAccessException] { 'EVIDENCE_WRITE=DENIED' } catch { 'EVIDENCE_WRITE=INCONCLUSIVE'; exit 3 }"
echo WRITE_TEST_EXIT_CODE=%ERRORLEVEL%
```

Expected: `MARKER_ACCESS=DENIED`, `EVIDENCE_WRITE=DENIED`, and both test exit codes zero. These are operator-reported access tests unless separately observed by the owner.

### 5. Owner/admin PowerShell: cleanup and integrity

Only after recording the results, hash the synthetic marker, remove that exact marker, and check its absence. Never delete an unexpected write-test file or unrelated evidence automatically.

```powershell
Get-FileHash -LiteralPath $marker -Algorithm SHA256
Remove-Item -LiteralPath $marker -ErrorAction Stop
if (Test-Path -LiteralPath $marker) { throw 'Marker cleanup failed.' }
$unexpected = Join-Path $directory "write-denial-$runId.tmp"
if (Test-Path -LiteralPath $unexpected) {
    throw 'Unexpected write-test file remains; preserve it for review.'
}
Get-ChildItem -LiteralPath $directory -Force
'SYNTHETIC_MARKER_CLEANUP=PASS'
```

The marker hash is not an authenticated rehearsal evidence hash. The current observer does not persist an evidence artifact or prevent replay across separate invocations. Do not claim durable evidence integrity, full cleanup or successful authorization from this procedure.

## Remaining blockers and recommendation

- Operator approval is required for the repaired probe, observer and synthetic marker operations.
- The actual restricted process, OS success path, exit status, marker denials and effective ACL have not been independently verified.
- The observer has not been integrated into the mock-only coordinator or a reviewed durable evidence-acceptance protocol.
- Cross-session parent exit status, all child processes, named pipes, inherited handles and complete cleanup remain unverified.
- Confirm the restricted account can read the exact probe file without changing ACLs. If it cannot, stop rather than bypassing the boundary.
- **Local synthetic rehearsal: NO-GO pending explicit approval and the checks above.**
- **Live Firebase, application startup and PostgreSQL operations: NO-GO.**
