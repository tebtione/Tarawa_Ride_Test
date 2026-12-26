# Owner-Side Supervisor Verification Report

Date: 2026-12-25

## Recommendation

**NO-GO for live Firebase execution and permanent live evidence authorization.**

The native synthetic owner-side supervisor is implemented and offline-validated. It is not a live Firebase supervisor and must not be used to infer live credential or Firebase readiness.

## Implementation

Added [OWNER_SIDE_SUPERVISOR.ps1](OWNER_SIDE_SUPERVISOR.ps1), an owner-only native PowerShell supervisor. It:

- Enforces `liveFirebaseAuthorization=false`.
- Requires the owner identity `SALUT\tebak`.
- Requires an existing owner-approved evidence directory that is not a reparse point.
- Rejects broad evidence-directory access and restricted-SID write access.
- Requires an exclusive run-ID claim and rejects duplicate, stale or pending run IDs.
- Resolves the restricted process by PID and verifies restricted SID `S-1-5-21-2370088039-1672668210-2177582017-1004`.
- Verifies the exact probe executable and command-line arguments and rejects run-ID mismatches.
- Checks process start time against an owner-generated UTC boundary.
- Waits for process completion with a bounded timeout and records the actual `.NET Process.ExitCode`.
- Kills only a timed-out synthetic process and then fails closed.
- Uses `.pending` staging, checksummed JSON evidence and atomic directory rename to `.committed`.
- Removes staging on failure and never repairs or promotes incomplete evidence.

The supervisor reuses the existing synthetic probe and process observer patterns. It does not contact Firebase, access credentials, start the application or connect to PostgreSQL.

## Modified Files

| File | Change |
|---|---|
| `OWNER_SIDE_SUPERVISOR.ps1` | Added native synthetic owner-side process supervisor and evidence persistence. |
| `MANUAL_TRREHEARSAL_PIPE_CHECK.ps1` | Preserved Live-mode fail-closed guard. |
| `tests/windowsRestrictedRehearsal.unit.test.mjs` | Added supervisor source/runtime and Live guard regressions. |
| `tests/restrictedFirebaseCredentialLauncher.unit.test.mjs` | Updated mocked Live tests to assert that Live mode remains blocked. |

## SHA-256 Hashes

| File | SHA-256 |
|---|---|
| `OWNER_SIDE_SUPERVISOR.ps1` | `A50AE132DEE42EEE1AE05777AE54648733823F0B1121DB0E9761AC3C003DA885` |
| `MANUAL_TRREHEARSAL_PIPE_CHECK.ps1` | `1C6607B98C8197FD392879D42AD21BD9C51444A46570F9D2EC3655556F480BA1` |
| `tests/windowsRestrictedRehearsal.unit.test.mjs` | `929C4D7618E84B01FCC6A6C367F5AF0B73F25B8FB4914F09BC4046DB3186236D` |
| `tests/restrictedFirebaseCredentialLauncher.unit.test.mjs` | `4347436664C36E0363C04C8EF679E09D9D03AC37A8E11BB88E6AAA3D60591095` |

The launcher hash in the previously verified integrated report was `1C6607B98C8197FD392879D42AD21BD9C51444A46570F9D2EC3655556F480BA1`. The same hash is reported independently by `Get-FileHash`.

## Actual Validation

- Native supervisor PowerShell 7 parser: passed.
- Supervisory and restricted-process focused suite: 56 tests passed.
- Updated credential launcher and Windows rehearsal suite: 13 tests passed.
- `npm run lint`: passed.
- `npm run build`: passed.
- Full `npm test`: 150 tests, 148 passed, 1 skipped, 1 failed.
- The sole remaining full-suite failure is `tests/rehearsalAuthentication.test.mjs`, because owner-context `C:\TarawaRehearsal\work\rehearsal_operator.pw` access returned `EPERM`. This is the protected restricted-artifact boundary, not a successful application or database assertion.
- No live Firebase request, credential generation, private-key creation, database connection or application startup occurred.

## Synthetic Successful-Execution Procedure

This procedure requires an already approved and separately opened restricted session. It remains synthetic and does not authorize Firebase or database operations.

### Restricted terminal

Run in `SALUT\TRRehearsal`, PowerShell 7:

```powershell
$runId = [guid]::NewGuid().ToString()
$notBefore = [DateTime]::UtcNow.ToString('o')
$child = Start-Process `
  -FilePath 'C:\Program Files\PowerShell\7\pwsh.exe' `
  -ArgumentList @(
    '-NoProfile','-NonInteractive','-File',
    'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1',
    '-RunId',$runId,'-ObservationSeconds','60'
  ) `
  -PassThru -NoNewWindow

[pscustomobject]@{
  runId = $runId
  processId = $child.Id
  notBeforeUtc = $notBefore
} | ConvertTo-Json -Compress
```

Expected: exactly one object with a UUIDv4, PID and UTC start boundary. Do not report credentials or process command lines.

Stop if:

- The process identity is not `SALUT\TRRehearsal`.
- The profile is not `C:\Users\TRRehearsal`.
- The probe reports a credential/runtime override.
- The probe cannot complete.

### Owner terminal

Run only after the restricted terminal returns the PID and run ID. An elevated owner terminal is required if Windows CIM owner-SID lookup is denied.

```powershell
& 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\OWNER_SIDE_SUPERVISOR.ps1' `
  -ProcessId <PID> `
  -RunId '<UUID>' `
  -NotBeforeUtc '<UTC_O_VALUE>' `
  -ExpectedProbeSha256 '8D5E1FA4C7E8D5...replace-with-Get-FileHash-result' `
  -EvidenceDirectory 'C:\TarawaRehearsal\supervisor-evidence' `
  -TimeoutSeconds 90
```

Calculate the expected hash locally:

```powershell
(Get-FileHash -Algorithm SHA256 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1').Hash
```

Use that exact hash in place of the placeholder. Do not use the supervisor hash as the probe hash.

Expected: one JSON record with `status=COMMITTED`, matching run ID/PID, zero exit code, `liveFirebaseAuthorization=false`, and an evidence path under the approved directory.

Stop if:

- Identity, SID, executable or arguments do not match.
- PID reuse or start-time mismatch is detected.
- The process times out or exits nonzero.
- The evidence directory is missing, reparse-pointed or broadly writable.
- Restricted SID write access is detected.
- The evidence record is pending, duplicate or incomplete.

## Remaining Blockers

1. The supervisor does not itself launch a process under `SALUT\TRRehearsal`; it observes an independently started process. Cross-session launching still requires separately approved Windows credential handling or an approved broker.
2. It proves synthetic process ownership, PID, executable, arguments, start time and exit code. It does not independently verify real cleanup of credentials, named pipes or live verifier processes.
3. Owner-only evidence-directory effective ACL and restricted negative-write access must be verified by an authorized administrator.
4. Live Firebase credentials and token delivery remain unimplemented and unauthorized.
5. PostgreSQL, application startup and any database authentication test remain outside scope.

## Integrity Limitation

The native script can establish that the observed process handle belongs to the expected PID/start identity and exits successfully. A PID can still be reused after observation, but the process handle and recorded creation time bound the observed process; command-line and SID validation prevent replay across the observed run. It cannot prove every downstream cleanup artifact or live credential boundary, so this implementation does not justify live authorization.
