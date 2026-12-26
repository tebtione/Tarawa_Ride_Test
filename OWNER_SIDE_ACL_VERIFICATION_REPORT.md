# Owner-Side ACL Verification Report

Date: 2026-12-25

## Status

The owner-side staged-ACL verification defect is corrected. No ACL or evidence changes were made.

## Root Cause

The old dangerous-rights mask used composite rights such as `Modify` and `FullControl`. Those composites overlap with legitimate `ReadAndExecute`, so the owner check incorrectly rejected the current staged ACL.

## Correction

The owner supervisor now validates:

- exact restricted allowed rights containing `ReadAndExecute` and `Synchronize`;
- `WriteData` prohibited;
- `AppendData` prohibited;
- `CreateFiles` prohibited;
- `CreateDirectories` prohibited;
- `WriteAttributes` prohibited;
- `WriteExtendedAttributes` prohibited;
- `Delete` prohibited;
- `DeleteSubdirectoriesAndFiles` prohibited;
- `ChangePermissions` prohibited;
- `TakeOwnership` prohibited.

## Actual Staging ACL

Both the staging directory and staged file show:

- owner `SALUT\tebak`;
- inheritance protected;
- no reparse point;
- restricted `SALUT\TRRehearsal` rule:
  `ReadAndExecute, Synchronize`;
- no restricted write or administrative rights.

## Evidence State

- evidence directory: `C:\TarawaRehearsal\supervisor-evidence`;
- owner `SALUT\tebak`;
- inheritance protected;
- ACL rule count `4`;
- entry count `0`;
- no reparse point.

## Hashes

| File | SHA-256 |
|---|---|
| `OWNER_SIDE_SUPERVISOR.ps1` | `6CFDADD76D9D3FBA071AD113F46EB3981AA8024777F37EBF31CB7A5AF3E0022A` |
| `tests/windowsRestrictedRehearsal.unit.test.mjs` | `0585FFCADCF61743641C55FAC50370184651DBCDFB0CD3BE41B231EF053886C6` |
| staged synthetic probe | `C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306` |

## Validation

- 29 focused staged-ACL, supervisor and launcher tests passed.
- Full suite: 155 tests, 150 passed, 5 skipped, 0 failed.
- `npm run build`: passed.
- No staged or evidence ACL was modified during validation.
- No timed probe or owner supervisor was started.
