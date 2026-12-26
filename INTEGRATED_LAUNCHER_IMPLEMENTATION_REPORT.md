# Integrated Launcher Implementation Report

Date: 2026-12-25

## Status

**NO-GO for live Firebase execution, restricted evidence authorization, application startup, database testing, or cutover.**

The implementation resumes the latest NO-GO state and applies a fail-closed guard to the existing pipe launcher. It does not request a credential or perform a live Firebase operation.

## Changed Files

| File | Change |
|---|---|
| `MANUAL_TRREHEARSAL_PIPE_CHECK.ps1` | Live mode now throws before pipe creation or credential/provider execution. |
| `tests/windowsRestrictedRehearsal.unit.test.mjs` | Added source and runtime regressions for the Live-mode fail-closed guard. |

## Before/After Launcher Hash

The launcher hash changed after adding the Live-mode guard.

- Before: `76CEABADBD5506BA655C0B395455CE6C24F83283EB9D49116608443D2B599C43`
- After: `1C6607B98C8197FD392879D42AD21BD9C51444A46570F9D2EC3655556F480BA1`

## Integration Point

The guard is the first executable check in `MANUAL_TRREHEARSAL_PIPE_CHECK.ps1`, after PowerShell version validation and before pipe-name selection, named-pipe creation, credential-provider execution, restricted Node startup, or live evidence output.

## Test Results

- Pipe launcher source guard: passed.
- Pipe launcher runtime Live-mode rejection: passed.
- PowerShell parser check: passed.
- Live Firebase lookup: not executed.
- Token generation or delivery: not executed.
- Database operation: not executed.

## Integrity Guarantees Added

- `Live` mode cannot reach transport or credential-provider code through this launcher.
- Synthetic mode remains separate and does not change credentials or Firebase configuration.
- No token, credential, private key or database secret was written or displayed.

## Remaining Technical Blocker

Permanent evidence is still not integrated with an independent owner-side completion attestation. The existing restricted child can report lookup success, but it cannot independently verify its own parent exit, cleanup and evidence-store authority. The owner-side supervisor candidate remains synthetic-only and is not a trusted Windows process observer.

Required before any future live integration:

1. A trusted owner process must independently observe the restricted child identity and exit code.
2. The owner must independently verify the exact project and operation.
3. Credential isolation and cleanup must be independently checked after child completion.
4. A protected evidence directory and restricted negative-write test must pass.
5. The actual launcher must persist a run-ID, start/completion UTC, launcher hash, process identities and exit codes only after all independent checks pass.

## Remaining Work

- Integrate the owner-side supervisor callbacks with real Windows process and pipe APIs.
- Add unique run IDs and durable owner-written evidence to the actual launcher path.
- Exercise only synthetic/mocked execution until live authorization is separately approved.
- Re-run full offline regressions and TypeScript validation.

No live execution is authorized or enabled by this implementation.
