# Protected Artifact and Isolation Readiness Report

Date: 2026-12-25

## Recommendation

**NO-GO** for live Firebase execution, application startup, database testing or cutover.

The completion report is intact. The protected-artifact failure is a deliberate Windows access boundary: the owner execution context cannot read `C:\TarawaRehearsal\work\rehearsal_operator.pw`. It is not evidence of a database failure or an application assertion failure.

The applicable offline suite passes when the protected credential suite is excluded. Live isolation remains unverified.

## Phase A - Protected-Artifact Investigation

### Completion Report Integrity

- File: `OWNER_SIDE_SUPERVISOR_COMPLETION_REPORT.md`
- Expected SHA-256: `DE85FB05F39D9FFF055F5135245B02367E43412830625E039A56ECDE7FDBB204`
- Actual SHA-256: `DE85FB05F39D9FFF055F5135245B02367E43412830625E039A56ECDE7FDBB204`
- Result: **MATCH**

### Exact Failed Test

- Test file: `tests/rehearsalAuthentication.test.mjs`
- Test/module source line: line 7 reads the protected file
- Protected file: `C:\TarawaRehearsal\work\rehearsal_operator.pw`
- Complete sanitized Node error:

```text
Error: EPERM: operation not permitted, open 'C:\TarawaRehearsal\work\rehearsal_operator.pw'
```

- Node error code: `EPERM`
- Node system errno: `-4048`
- The test failed during module initialization, before database connection or test assertions.

### Protected-Artifact Hashes

| Item | Expected hash | Actual hash | Result |
|---|---|---|---|
| Completion report | `DE85FB05F39D9FFF055F5135245B02367E43412830625E039A56ECDE7FDBB204` | `DE85FB05F39D9FFF055F5135245B02367E43412830625E039A56ECDE7FDBB204` | MATCH |
| `rehearsalAuthentication.test.mjs` | No baseline found | `44AD3635B7B765E0DF128A7E51FE0AB8048EAB3209AD61A40A9672B1E19E79D4` | Recorded only |
| Protected `rehearsal_operator.pw` | No baseline or approved manifest found | Unavailable because owner-context access was denied | **NOT VERIFIED** |

The protected file was not read and no credential value or digest was exposed. An actual credential-file digest cannot safely be established from this execution context.

### Git and Worktree Findings

- `tests/rehearsalAuthentication.test.mjs` is untracked; `git ls-files` found no tracked entry.
- Git history has no tracked baseline entry for this test file.
- The worktree contains existing application modifications and many untracked completed security/migration artifacts.
- The protected password file is outside the repository and is not represented by a Git or repository baseline.
- No protected file was overwritten, restored or modified.
- No expected hash or test logic was changed or disabled.

### Root-Cause Determination

The root cause is **permissions/isolation**, not a stale test assertion or a database defect:

1. The protected file exists but the owner context receives `UnauthorizedAccessException`/Node `EPERM`.
2. The test reads the file at module startup.
3. No database client connects before that read.
4. No approved baseline hash exists for the protected file.
5. The file was not modified, so unauthorized modification cannot be established or disproved by the available evidence.
6. There is insufficient evidence to classify the file as stale, missing or intentionally changed.

The safe classification is: **protected credential artifact not accessible to the owner execution context**.

Do not overwrite or replace the file, update an expected hash, or expose it until an authorized restricted operator establishes the approved identity, baseline and integrity requirements.

### Skipped Test

- Name: `isolated project-scoped Firebase authentication and migrations`
- File: `tests/authentication.test.mjs`
- Skip condition: `process.env.RUN_ISOLATED_AUTH_TESTS !== '1'`
- Reason: the opt-in environment flag is absent in this run.
- It is skipped intentionally and is not evidence of live Firebase or database execution.

## Phase B - Offline Security Readiness

### Owner-Side Supervisor Review

The implementation in `CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs`:

- generates UUIDv4 run IDs;
- records ISO 8601 UTC start and completion timestamps;
- requires exact parent and child identities;
- requires independent parent/child process verification;
- requires parent exit code 0 and child exit code 0;
- requires exact project, operation and successful synthetic lookup fields;
- requires credential isolation findings to be clear;
- requires credential-artifact, verifier-process and named-pipe cleanup findings to be clear;
- requires the claim to remain as a retained tombstone;
- uses a claim, pending directory, checksummed payload and atomic rename to `.committed`;
- rejects duplicate IDs, incomplete data, corruption, wrong identities, wrong exit codes and cleanup failures.

Evidence is not accepted as authorization unless all independent verification fields pass.

Synthetic evidence is explicitly identified by `OFFLINE_SYNTHETIC_ONLY` or `OFFLINE_SUPERVISOR_COMPLETE` in separate candidates and cannot establish a live Firebase result. The supervisor still requires independent real callbacks and protected-directory verification before any live integration.

### Windows Account

Read-only account inspection:

- Name: `TRRehearsal`
- SID: `S-1-5-21-2370088039-1672668210-2177582017-1004`
- Enabled: `true`
- Password required: `true`
- Password may be changed: `false`
- Description: `Restricted rehearsal runner`
- Password last set: `2026-12-22 23:45:42Z`
- Last logon observed: `2026-12-25 02:33:48Z`

No membership in the common local groups queried was found for this SID. That result is not an exhaustive effective-membership or security-group verdict.

No account permission or password was changed.

### NTFS/Directory Readiness

Read-only metadata:

- `C:\TarawaRehearsal`: access denied in the owner context.
- `C:\TarawaRehearsal\work`: access denied in the owner context.
- `C:\TarawaRehearsal\evidence`: does not exist.
- `C:\Users\TRRehearsal`: access denied in the owner context.

The owner context cannot establish ACL ownership or effective access for those restricted paths.

The existing `C:\TarawaRehearsal\work` location is not an evidence destination until it is independently approved and inspected. `C:\TarawaRehearsal\evidence` is a candidate only; it does not currently exist and must not be created or ACL-modified without explicit approval.

Suitable target requirements, before use:

- ordinary directory, not a reparse point;
- protected from inherited broad write access;
- approved owner has required write access;
- restricted process is the only operational writer if that is the approved design;
- selected untrusted identities receive denied effective access;
- parent-directory traversal is independently reviewed;
- explicit deny rules, inherited rules and group membership are considered;
- file ACLs and directory inheritance require separate review;
- no unrestricted transcripts or credential-bearing files are placed in it.

Administrator approval is required before creating the candidate directory or changing ACLs, ownership or service settings.

### Credential Isolation

The following must be independently established by the authorized operator:

- restricted process environment has no credential override variables;
- owner ADC and `.env` artifacts are denied to the restricted process;
- private key, refresh token and owner credential artifacts are absent or denied;
- no credential bytes are inherited through environment or process handles;
- named pipes are owner/restricted-only and peer identities are independently verified;
- parent and child exit codes are 0 before success can be accepted;
- credential provider and verifier processes are terminated;
- credential provider buffers are cleared to the extent technically possible;
- named pipes are closed and dismounted;
- known credential artifacts and temporary evidence are absent or retained under policy.

This report does not claim that these are live-verified.

## Phase C - Regression Verification

### Final Applicable Results

| Check | Result |
|---|---|
| Supervisor suite | 14 passed, 0 failed |
| Applicable offline suite excluding protected credential suite | 138 passed, 1 skipped, 0 failed |
| Full suite | 138 passed, 1 protected-artifact failure, 1 skipped |
| TypeScript `npm run lint` | passed |
| Offline `npm run build` | passed |
| PowerShell parser validation | passed |
| Completion report integrity | matched |
| Protected credential-file integrity | not verifiable; no baseline and owner access denied |

The applicable suite excluded only `tests/rehearsalAuthentication.test.mjs`. No database test in that suite was executed.

## Hashes

| File | SHA-256 |
|---|---|
| `OWNER_SIDE_SUPERVISOR_COMPLETION_REPORT.md` | `DE85FB05F39D9FFF055F5135245B02367E43412830625E039A56ECDE7FDBB204` |
| `tests/rehearsalAuthentication.test.mjs` | `44AD3635B7B765E0DF128A7E51FE0AB8048EAB3209AD61A40A9672B1E19E79D4` |
| `CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs` | `F8D269DD0933AE020ABFD88E918F2B1930C277DDC9B4E9C825F6A348E2417348` |
| `tests/ownerSideSupervisor.unit.test.mjs` | `1BA348354FBBB82D38622E2B37ACAF57DB2362177F6628157CF1C67ED06ECBF9` |
| `OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1` | `1DEC346219BBEDD630E394848F4085EFA5BEAD6ED315A74A22A1D625514677AF` |

The protected credential file itself was not hashed.

## Required Manual Operator Actions

Run these from the existing protected restricted session. Do not copy credentials or tokens into chat or files.

1. Verify the restricted identity and profile:

```powershell
if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal' -or
    $env:USERPROFILE -ine 'C:\Users\TRRehearsal') {
    throw 'Wrong restricted identity or profile.'
}
'IDENTITY_PASS'
```

2. Have an authorized administrator, in a separate elevated session, verify whether `C:\TarawaRehearsal\evidence` exists and record only owner, protected-status and rule metadata:

```powershell
$p = 'C:\TarawaRehearsal\evidence'
if (-not (Test-Path -LiteralPath $p)) { 'EVIDENCE_DIRECTORY=ABSENT'; return }
$i = Get-Item -LiteralPath $p -Force -ErrorAction Stop
if ($i.PSIsContainer -and -not ($i.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    $acl = Get-Acl -LiteralPath $p -ErrorAction Stop
    [pscustomobject]@{
        Owner = $acl.Owner
        Protected = $acl.AreAccessRulesProtected
        Rules = @($acl.Access | Select-Object IdentityReference,AccessControlType,
            FileSystemRights,InheritanceFlags,PropagationFlags,IsInherited)
    } | ConvertTo-Json -Depth 4 -Compress
} else { 'EVIDENCE_DIRECTORY=INVALID' }
```

3. Do not create or change the directory or ACL. Creation and ACL changes require explicit administrator approval.

4. If the directory is approved and ordinary, have the restricted operator run the synthetic metadata-only write and cleanup procedure from `OFFLINE_RESTRICTED_OPERATOR_REVIEW.md`.

5. Have an approved separate unprivileged identity attempt only a read-open against the exact synthetic probe basename. `UnauthorizedAccessException` is expected; missing files or other errors are inconclusive.

6. In both owner and restricted sessions, perform only metadata-only opens of the approved owner credential artifacts. `UnauthorizedAccessException` is expected. Never read or print contents.

7. Separately establish cleanup of credential artifacts, verifier processes and named pipes.

8. The operator may rerun `tests/rehearsalAuthentication.test.mjs` only in the approved restricted session after authorization and a recorded approved artifact integrity baseline. It must not be run from the owner context merely to bypass access controls.

## Unresolved Issues and Outstanding Limitations

1. The protected credential-file actual SHA-256, approved baseline and integrity status are unavailable.
2. The protected test cannot run safely in the owner context.
3. The work and profile trees cannot be ACL-reviewed in the owner context.
4. `C:\TarawaRehearsal\evidence` does not exist.
5. No exhaustive untrusted effective-access review has been performed.
6. Live restricted/owner process exit evidence is not available.
7. Credential environment, inherited handles and named-pipe cleanup are not live-verified.
8. No PostgreSQL or Firebase live operation was performed.
9. Synthetic success cannot establish live authorization.

## Next Controlled Windows Isolation Rehearsal

Before any live Firebase operation:

1. Obtain separate explicit approval for the evidence directory and the exact restricted test identity.
2. If approved, have an administrator create/configure the evidence directory; do not modify ACLs outside that approval.
3. Run the read-only and negative-access operator procedure.
4. Establish independent restricted-side cleanup attestation.
5. Record only sanitized status, UTC timestamps and hashes.
6. Run the protected database suite only if explicitly authorized and against the rehearsal port/database.
7. Re-run supervisor, applicable suite, lint, build and PowerShell syntax.
8. Reassess GO/NO-GO without using synthetic evidence as live authorization.
