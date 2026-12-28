# Independent Resource and Integrated Regression Readiness Report

Date: 2026-12-28

## Previous Milestone

- Previous report: `ENVIRONMENT_ISOLATION_AND_RESOURCE_OWNERSHIP_READINESS_REPORT.md`
- Previous report SHA-256: `B16D3A24B7DA3838E95C77C329A043B842B4D1BB60D9208A447F3CB483C63C09`

The previous report is preserved unchanged.

## Executive Status

- Environment isolation: GO.
- Legacy resource preservation: GO; the historical markerless directory was not modified or deleted.
- Independent workspace safety: GO.
- New run cleanup completeness: GO in the independent workspace lifecycle smoke.
- Offline regression validation: GO.
- Integrated regression validation: NO-GO for this milestone; no integrated run was executed.
- Isolated account deletion: NO-GO.
- Live account deletion: NO-GO.
- Physical Android: NO-GO.
- Live Firebase: NO-GO.
- Google Play: NO-GO.
- Apple App Store: NO-GO.

## Legacy Directory Risk Assessment

Preserved directory:

`C:\Users\tebak\AppData\Local\Temp\TarawaRideSynthetic-2aaad794-a2d8-4fc2-a357-e2b523600ced`

Verified findings:

- Exists and remains unchanged.
- No reparse point.
- No ownership marker or ownership manifest.
- No `postmaster.pid` file.
- No active PostgreSQL listener on 5433.
- No active process or runner lock references the directory.
- No environment variable references the directory.
- No runner cleanup logic scans or recursively deletes it.

Ownership remains inconclusive, so the directory is preserved and explicitly excluded from new-run cleanup.

## Independent Workspace Design

New canonical workspace:

- Project-local: `.tarawa-independent-synthetic/<runId>`
- Outside the OS temporary directory.
- Outside the legacy directory.
- No exact overlap or parent-child relationship with the legacy directory.
- No reused run ID or ownership marker.
- Exclusive per-run manifest and marker.
- Independent runner lock under the workspace.

The runner no longer creates the new cluster under `TarawaRideSynthetic-*` in the OS temp directory.

## Independent Workspace Smoke

Smoke run ID: `7d679953-01ec-4717-a2b5-be630b004983`

Verified:

- Unique independent workspace resolved.
- Ownership manifest and marker written.
- Ownership validation passed.
- Synthetic-only content created.
- Exact run root removed.
- No independent workspace remained.
- No runner lock remained.
- Legacy directory remained present.
- 5433 remained closed.

## Environment Isolation

Synthetic child environments explicitly blank forbidden database variables and restore only approved synthetic URLs after validator acceptance.

Verified original database endpoints remain prohibited.

## Resource Preservation and Cleanup

The runner cleanup helper is exact-root based:

- No `%TEMP%` wildcard scan.
- No legacy directory inclusion.
- No cleanup without matching run ID, manifest, marker and canonical path.
- Reparse-point directories are rejected.

## Offline Regression Results

Complete offline suite: 286 tests, 280 passed, 0 failed, 6 skipped.

Six database-gated skips:

- 1 isolated project-scoped Firebase/authentication migration suite.
- 4 rehearsal database tests.
- 1 isolated PostgreSQL account-deletion saga suite.

Lint, production build and offline-synthetic build passed.

## Integrated Execution Decision

No integrated run was executed in this milestone.

Independent workspace and legacy exclusion are proven, but database-backed execution remains a separate authorized stage.

## Security and APK Preservation

- Existing APK SHA-256: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`
- Live account deletion remains disabled behind HTTP 503.
- Original PostgreSQL remains on 5432 and unchanged.
- No original database connection or data access occurred.
- No live Firebase operation occurred.
- No ADB or physical Android operation occurred.
- No APK modification occurred.

## Files Modified

- `scripts/run-isolated-regression.mjs`
- `src/lib/databaseIsolation.ts`
- `tests/isolatedRunnerSafety.test.mjs`
- `scripts/independent-workspace-smoke.mjs`

## Source Hashes

- Runner: `63B3DF68E5268AB1F653FE77E316919EC306358153680EC9059D9BB4133378BB`
- Independent workspace smoke: `58B73A3BC8596ECBC6CA16F8B89EF344429F50692A04FF5FA83951B49A601EE1`
- Isolation validator: `C483C2FC80876AEFCC9108489A76EDDA512D559D850E9133442C5901F4CA18D3`
- Runner safety tests: `EF196446F77B4FEA08F41F4763243D4E62F477A888302A6A1A5140F7152616F6`

## GO/NO-GO Matrix

| Area | Recommendation |
|---|---|
| Environment isolation | GO |
| Legacy resource preservation | GO |
| Independent workspace safety | GO |
| New run cleanup completeness | GO |
| Offline regression validation | GO |
| Integrated regression validation | NO-GO until a separately approved execution stage |
| Isolated account deletion security | NO-GO |
| Live account deletion | NO-GO |
| Physical Android testing | NO-GO |
| Live Firebase integration | NO-GO |
| Google Play | NO-GO |
| Apple App Store | NO-GO |

## Remaining Blocker

The markerless historical directory remains preserved and ownership is inconclusive. It is no longer part of the independent run or cleanup boundary.
