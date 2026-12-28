# Offline Asset Staging EPERM Investigation and Readiness Report

**Date:** 2026-12-28  
**Workspace:** `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`  
**Branch:** `main`  
**Result:** A concurrent staging collision reproduced `EPERM` in an isolated synthetic fixture. This is a confirmed failure mechanism, but the historical incident's exact cause remains unproven. No project staging, source edit, APK build, or device operation was performed.

## Scope and authorization boundary

This investigation used read-only project inspection and bounded filesystem experiments under unique `%TEMP%` fixture roots. It did not retry the replacement against project assets. The temporary PowerShell harness and fixture roots were removed. The existing staging script, tests, project assets, ACLs, application source, and APKs were not modified.

## Preflight and protected-resource checks

- The previous **Offline Asset Staging Remediation and Android Build Readiness Report** has SHA-256 `AFCD418878B53327AB3E537792C7F41A2E29FE90556177607A7159C00D404E42`; its `.sha256` sidecar matches.
- The worktree is on `main` and was already dirty from earlier milestones. Existing changes in `src/App.tsx`, `src/components/ActivityView.tsx`, `src/components/PassengerView.tsx`, `src/lib/offlineSyntheticApi.ts`, `src/types/domain.ts`, `tests/androidSyntheticLayout.test.mjs`, `tests/offlineSyntheticWorkflow.test.mjs`, `src/lib/topLevelNavigation.ts`, and prior reports were preserved. No changes were made to these files.
- The staging script remains SHA-256 `FA11F65B5F66A09E0244DE71670FFEB0E0DF23ADD031F1DD0105B4F29F336E64`; its focused test remains `B13BB54F72CB4FDFD1BD964BA7B50F43812D0B7CE36D5E10FCD57210C4579381`. Neither has a worktree diff.
- The staged tree still matches `dist`: 30 files in each, with zero missing paths, extra paths, or size/hash mismatches.
- The current synthetic APK is unchanged at 18,056,660 bytes, SHA-256 `38282CABB8ADDAEDBDAF6C780D564237D76CDB7054963DAEDAAAF1D757FBB49A`. The recognized prior synthetic APK backup is unchanged at 18,055,765 bytes, SHA-256 `E857B77A5DE4716E3D7597817AFB95A3A933D91B853ECA3060E897FCE3FED2B4`.
- The production/reference APK is unchanged at 17,652,592 bytes, SHA-256 `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`.
- `.env` and `firebase-applet-config.json` match the recorded fingerprints. Two prior recorded fingerprints do not match current files: offline `MainActivity.java` is `B1E278CC4A4193B707AE0F6C56AA4F58DF22BBD5AB6B0B4DDE926E7594DA7DFC` (prior report recorded `0A28CCD54E17878451C144C914C11E383A2E654D79880EA0E47A266B2194E6EE`), and `.env.example` is `655EBD67428A4979D028C33AB6E6F4D6D6C1D91E5450ADFCC7F607B28EE3B487` (prior report recorded `655EBD67428A4979D028C33AB6E6F2F02AC4CFC4999A4903CB5D0678639E96C34`). Both files match their `HEAD` Git blobs and have no worktree diff; this is a prior-record fingerprint discrepancy, not a change made during this investigation.
- ACL reads show the existing `Everyone — Deny DeleteSubdirectoriesAndFiles` ACE and existing FullControl allow entries on the project/assets paths. The harness changed ACLs only on its synthetic fixture, restored the fixture ACL before cleanup, and did not apply ACL changes to the project.
- PostgreSQL service `postgresql-x64-19` remains Running/Auto with service PID 3768; its PostgreSQL child processes remain present. Port 5433 has no listener. Neither the service nor databases were accessed or changed.
- No project staging/Vite process or project runner lock was found. The exact `.tarawa-independent-synthetic\runner.lock` path is absent. Two unrelated Node processes identify as `@microsoft/jsts-upgrade-assistant --mcp`; they were left untouched. No diagnostic fixture root or temporary wrapper remains.
- The existing root-level `RUNNER_LOCK_COLLISION_REMEDIATION_AND_READINESS_REPORT.md` and sidecar were not modified.

## Historical failure evidence

The prior report records `npm run build:android-offline`: Vite completed, then `scripts/sync-offline-android-assets.mjs` failed at line 93 while renaming `.offline-public-mBVPjT` to `assets\public`, with Node `v26.15.0` and `EPERM`. The failed run's temporary source and contemporaneous handle/process state are no longer available. There is no retained evidence establishing that another staging invocation was running at that time.

The staging code creates a sibling temporary directory at line 87, removes the existing target at line 92, then renames the temporary directory at line 93. It has no destination-level serialization or mutual-exclusion lock. Existing staging tests run serially; the previously recorded suite result was 3/3 passed, exit 0, and was not rerun here.

## Isolated synthetic experiments

The corrected fixture run completed with exit code 0 on Node `v26.15.0` (PowerShell PID 11484; Node child operations ran in separate child PIDs). The wrapper's PowerShell parser validation passed. A first wrapper attempt stopped at a harness setup error before manifest checks; its fixture cleanup succeeded. The harness was corrected and the complete bounded run was repeated. Only the complete run below is used for conclusions.

| Synthetic experiment | Observed result |
|---|---|
| Rename a file while a non-delete-sharing file handle is open; retry after closing it | First rename returned `EBUSY`; retry succeeded. The fixture therefore reproduced a handle-contention failure, but not the historical `EPERM`. |
| Rename a directory while a directory handle without delete sharing and a deny-delete fixture ACL are present | Rename succeeded while the handle was open. The fixture ACL/handle combination did not reproduce the failure. |
| Two simultaneous renames of the same source to separate absent destinations | Both promises reported success. Destination contents were not asserted; this observation does not establish a safe concurrency guarantee. |
| Create the destination directory immediately before renaming the staged directory | Node returned `EPERM` at `rename`, matching the historical error code. |
| Run two bounded staging sequences against one synthetic target | One contender's rename returned `EPERM`; the other succeeded. The final target's three expected paths (`index.html`, `assets/app.js`, `assets/app.css`) matched the expected path manifest. |
| Inject interruption after removing the old target and before rename | The target remained absent; the harness removed only its owned staging fixture. This demonstrates that the current remove-then-rename sequence has a replacement gap if interrupted. |
| Leave a stale staging sibling; compare altered and incomplete fixture manifests | The stale sibling remained detectable; a deliberately altered SHA-256 and a missing manifest path were both detected by the fixture checks. |

The unique temporary root was removed after the successful run; a subsequent check found no `TarawaOfflineStagingDiag-*` roots. The first run's harness exception was also followed by successful fixture cleanup.

## Root-cause assessment

**Confirmed:** overlapping staging attempts that share one destination can produce `EPERM` at the final rename. A destination that appears before rename can also produce `EPERM`. The current staging function does not serialize callers, so this is a credible explanation for a historical failure if two builds/staging calls overlapped.

**Not established:** no evidence shows that such an overlap occurred during the historical run. The matching project ACL alone was not shown to cause the error; the synthetic directory-handle/ACL test succeeded. A withheld file delete-sharing handle produced `EBUSY`, not `EPERM`. No source-level correction was made because the authorized scope excluded modifying the staging implementation/tests, and no historical trace confirms the concurrent-caller hypothesis.

## Validation and limitations

- PowerShell syntax validation of the temporary wrapper: **PASS**.
- Corrected synthetic fixture run: **PASS**, exit 0; expected injected errors were recorded as fixture outcomes, not harness failures.
- Prior focused staging test suite: **3/3 PASS**, exit 0 in the earlier milestone; not rerun.
- TypeScript checks, application tests, asset staging, Android builds, APK rebuilds, and integrated rehearsals: **NOT RUN**.
- No source change, protected backup creation, ADB command, device/emulator operation, database query, live-service operation, or deployment occurred.

The retained evidence cannot determine whether the historical caller overlap occurred. A process/handle capture during a future disposable-fixture experiment could establish the schedule and provide an actionable trace, but another project-asset staging attempt is not justified for diagnosis.

## Readiness recommendation

| Action | Recommendation |
|---|---|
| Standard offline asset staging / APK build | **NO-GO for now.** Concurrent callers have a demonstrated `EPERM` path and the staging function has no serialization. Do not retry against project assets. |
| Staging source remediation and regression coverage | **Request separate authorization.** A narrowly scoped fix should serialize or otherwise safely coordinate staging calls and test overlapping invocations, destination races, interruption, ownership-safe cleanup, and manifest integrity. Preserve the existing fail-closed checks. |
| Full integrated rehearsal, APK deployment, or physical-device testing | **NO-GO.** None was authorized or performed in this investigation. |
