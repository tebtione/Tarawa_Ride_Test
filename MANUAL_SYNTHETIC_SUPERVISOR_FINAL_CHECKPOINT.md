# Manual Synthetic Supervisor Final Checkpoint

Date: 2026-12-25

## Status

Final preflight passed. No timed probe or owner supervisor was started. No staging or evidence content was changed.

## Security State

- Evidence directory: `C:\TarawaRehearsal\supervisor-evidence`
- Evidence owner: `SALUT\tebak`
- Evidence entry count: `0`
- Evidence inheritance protected: `True`
- Evidence reparse point: `False`
- Staging directory: `C:\TarawaRehearsal\synthetic-probe`
- Staging owner: `SALUT\tebak`
- Staging restricted rights: `ReadAndExecute, Synchronize`
- Staged probe SHA-256: `C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306`
- `liveFirebaseAuthorization=false`

## Implementation Files

- `OWNER_SIDE_SUPERVISOR.ps1`
- `PARSE_OWNER_SUPERVISOR_INPUT.ps1`
- `WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1`
- `WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1`
- `tests/windowsRestrictedRehearsal.unit.test.mjs`

## Hashes

| File | SHA-256 |
|---|---|
| `OWNER_SIDE_SUPERVISOR.ps1` | `6CFDADD76D9D3FBA071AD113F46EB3981AA8024777F37EBF31CB7A5AF3E0022A` |
| `PARSE_OWNER_SUPERVISOR_INPUT.ps1` | `CF1F39C335E44E55496E066109480BC499C47CA685DFAC71D1A587F83EBDB8BE` |
| staged synthetic probe | `C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306` |

## Validation

- Relevant staged-process and owner-supervisor suite: 31 passed.
- `npm run lint`: passed.
- No stale synthetic process was observed.
- No stale evidence record was observed.
- One restricted JSON line is validated by exact field allowlist, UUID, PID, hash and Live-state checks.
- Process identity, SID, executable, command line, owner timestamp boundary, exit code and evidence integrity remain independently verified by the owner supervisor.

## Observation Window

The existing 60-second synthetic probe remains sufficient. The owner terminal creates the UTC boundary immediately before restricted launch, the restricted terminal emits one JSON line, and the owner parser starts the supervisor while the process is running.

Increasing the observation window would lengthen process lifetime and require changing the probe hash and all command-line/observer expectations. It provides no security benefit for this synthetic run.

## Remaining Blockers

None for manual execution preparation. A new synthetic attempt requires explicit execution approval.

No live Firebase, credential, database or payment operation is authorized.
