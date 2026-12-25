# Owner-Side Supervisor Completion Report

Date: 2026-12-25

## Final Recommendation

**NO-GO** for live restricted Firebase execution, application startup, database authentication testing, or cutover.

The offline trusted owner-side supervisor implementation and synthetic verification suite are complete. Live identity isolation, NTFS effective access, credential isolation, and independent cleanup evidence remain outstanding and require authorized operator execution outside this process.

## Scope and Restrictions Observed

- No live Firebase lookup or Firebase account/project configuration change was attempted.
- No PostgreSQL database was modified and no service or listener was started or stopped.
- No live application was started.
- No authentication token or credential was requested, persisted, printed, or delivered.
- No Windows account permission or service setting was changed.
- No live security control was bypassed.
- The rehearsal database credential test remains excluded because the restricted credential file is protected and owner context access is denied.

## Implementation

The new offline-only owner-side supervisor:

- Generates a UUIDv4 run ID when a caller does not supply one.
- Records ISO 8601 UTC start and completion timestamps.
- Independently checks separate owner-parent and restricted-child results.
- Requires parent and child exit code 0, exact identities, exact project and operation, successful synthetic lookup, and independent verification status.
- Requires credential isolation findings for cleared environment overrides, denied owner artifacts and no inherited handles.
- Requires independent cleanup findings for credential artifacts, verifier processes and named pipes.
- Requires the run claim to be retained as a tombstone.
- Uses a claim, `.pending` staging directory, payload checksum, and atomic directory rename to `.committed`.
- Preserves pending or malformed data for recovery and does not promote or repair incomplete evidence.
- Refuses duplicate IDs, unauthorized directory verification, wrong identities, wrong exit codes, credential exposure findings, corrupted records and cleanup failures.

The accepted evidence record contains no token or credential field.

## Modified Files

| File | Change |
|---|---|
| `CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs` | Added offline owner-side supervisor, unique run ID/timestamps, independent verification, checksummed persistence and recovery. |
| `tests/ownerSideSupervisor.unit.test.mjs` | Added 14 synthetic supervisor tests. |
| `OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1` | Added a parseable, fail-closed NTFS ACL preflight that makes no ACL changes. |
| `OWNER_SIDE_SUPERVISOR_COMPLETION_REPORT.md` | This completion report. |

Existing dirty files and migrations in the worktree were not changed or reverted.

## SHA-256 Hashes

| File | SHA-256 |
|---|---|
| `CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs` | `F8D269DD0933AE020ABFD88E918F2B1930C277DDC9B4E9C825F6A348E2417348` |
| `tests/ownerSideSupervisor.unit.test.mjs` | `1BA348354FBBB82D38622E2B37ACAF57DB2362177F6628157CF1C67ED06ECBF9` |
| `OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1` | `1DEC346219BBEDD630E394848F4085EFA5BEAD6ED315A74A22A1D625514677AF` |

The report file is not self-hashed.

## Test Results

### Supervisor

- 14 supervisor tests passed, 0 failed.
- Covered: unique UUID run IDs, UTC timestamps, duplicate IDs, wrong/incorrect identities, parent and child exit codes, credential isolation, cleanup failure, unauthorized directory verification, corrupted evidence, process interruption and crash-left pending evidence.

### Full Offline Regression

- 140 tests executed.
- 138 passed.
- 1 failed.
- 1 skipped.
- The one failure is `tests/rehearsalAuthentication.test.mjs:7`: protected file `C:\TarawaRehearsal\work\rehearsal_operator.pw` returned EPERM in the owner execution context.
- This is an isolation boundary/authorization result, not evidence of a database or application defect.

### TypeScript and Build

- `npm run lint`: passed.
- `npm run build`: passed.
- Vite emitted only the existing large-chunk warning.
- PowerShell 7 parser check for `OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1`: passed.

## Evidence Security and NTFS Assessment

### Verified

- Synthetic evidence uses `0o600` for newly created evidence files.
- Candidate and supervisor persistence require exact JSON fields, exact state values, run-ID matches and SHA-256 payload checksums.
- Duplicate keys, extra fields, accessors, serialization hooks and token-like sensitive fields are rejected by the tested allowlists.
- `.pending` content is not recoverable as `.committed`.
- A committed directory requires exactly one `evidence.json` and valid checksummed payload.
- A committed result after interruption is treated only as recovery of an already atomically committed record.

### Assumed by the Offline Supervisor

- `verifyEvidenceDirectory` must independently attest `ntfsAclVerified=true`, `ordinaryDirectory=true`, `reparsePoint=false`, `ownerOnlyWrite=true`, and `unprivilegedDenied=true`.
- In the present execution context, an independently approved unprivileged negative-access result was not observed, so these properties are not live-verified.

### Remaining NTFS/ACL Limitations

- The ACL script is not a substitute for effective-access review.
- It does not change ACLs.
- It does not itself establish that all inherited, explicit deny/allow, traversal and reparse rules are safe.
- It reports `unprivilegedDenied=false` and requires an authorized separate negative-access test.
- Windows ACL inheritance, effective access for all relevant identities/groups, named-pipe ACLs, inherited process handles and managed-memory erasure remain outside the synthetic tests.

## Interrupted, Failed and Unauthorized Runs

- Interrupted before commit: no `.committed` evidence is accepted.
- Interrupted after rename: recovery may recover the committed record because the rename was the durable commit boundary.
- Corruption or payload mismatch: `INCOMPLETE`.
- Cleanup failure: `PENDING_CLEANUP`; not successful authorization.
- Unauthorized evidence directory or wrong process identity: blocked.
- Duplicate run ID: blocked before verifiers execute.
- Stale or pending evidence: never promoted.

## Remaining Blockers

1. Actual owner-parent identity and restricted-child identity in the separate sessions require independent operator observation.
2. Restricted-process parent/child exit codes require live process evidence from the controlled supervisor.
3. Evidence-directory effective NTFS access for all untrusted identities/groups remains unverified.
4. Real credential environment, owner artifact denial and inherited-handle isolation remain unverified.
5. Independent process and named-pipe cleanup remains unverified.
6. Live Firebase lookup remains explicitly blocked and unperformed.
7. Protected PostgreSQL credentials and the 5432 instance remain outside this execution context.
8. The full rehearsal database suite cannot run until the authorized restricted artifact is available to that test identity.

## Exact Next Steps

1. An authorized operator must review and approve the exact evidence directory and every required ACL/traversal principal.
2. In separate genuinely owner and restricted sessions, run only the existing operator-review ACL and negative-access probes.
3. Complete independent cleanup verification and report only sanitized pass/fail statuses.
4. If all live isolation checks pass, integrate the supervisor with a separately approved launcher by supplying real independent verifier callbacks and a protected NTFS directory.
5. Do not authorize a live lookup until the exact owner, restricted identity, project, service account, launcher SHA-256 and evidence directory are recorded in a new operator-approved run.
6. Re-run the 14 supervisor tests and full offline suite after integration.
7. Re-run TypeScript and build checks.
8. Reconsider GO only after the evidence directory and all live process/credential/cleanup evidence are independently verified.

## Recommendation

**NO-GO**
