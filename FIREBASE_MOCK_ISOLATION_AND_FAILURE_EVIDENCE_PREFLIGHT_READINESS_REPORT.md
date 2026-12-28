# Firebase Mock Isolation and Failure Evidence Preflight Readiness Report

## Decision

**NO-GO.** Focused failure-injection validation failed, so the complete offline suite, final mandatory integrated preflight, PostgreSQL startup, and integrated execution were not run. The failed validation was not automatically retried. Further remediation or execution requires explicit approval.

- Previous preflight report: `FINAL_CONTROLLED_SYNTHETIC_INTEGRATED_SECURITY_VALIDATION_REPORT.md`.
- Previous report SHA-256, verified unchanged: `ADABA3E38F2453816353005C4B6A163AAA3681249C3CEE0FE9DCA5941A73B7E3`.
- Previous targeted reliability report SHA-256, verified unchanged: `FA0F21063B81BA42462132045179E17328772804373831148C2B77ECF7E1A63B`.
- Prior offline 309-pass/6-skip and targeted database 13-pass results are historical, not new validation.

## Original Preflight Blockers

1. The runner set `TARAWA_TEST_USE_MOCK_FIREBASE=1`, but the Firebase Admin initialization did not consume it and initialized the real SDK. An ambient application-default credential file was present by existence check only. This was a confirmed missing enforcement path; the retained preflight did not establish that a live operation had actually occurred.
2. The structured reporter omitted error messages and string assertion values, while fuller failure output was stored in the disposable workspace. This was a confirmed evidence-retention and detail gap, not proof that historical omitted evidence can be reconstructed.

## Firebase Mock Changes and Limits

- `firebase-admin.ts` now selects a provider before dynamically importing the live Admin SDK. Synthetic selection requires an explicit mock flag, a valid run ID, the approved synthetic project, and either isolated database mode or an offline-only test mode. Selected inherited credential/configuration indicators are rejected.
- The synthetic verifier is an immutable local JSON test double. Invalid tokens reject; mutation of its verifier is rejected. The database-gated authentication test no longer installs its own mutable verifier. No live SDK is imported by the verified synthetic module path.
- The offline profile supplies explicit mock markers and clears inherited credential/database settings. A missing Node test context configuration is rejected before the injected production loader is called.
- Focused Firebase/profile checks passed **8/8**. An actual subprocess installed a module-resolution guard against `firebase-admin/app` and `firebase-admin/auth` and a `fetch` guard; valid synthetic initialization and a missing-configuration case produced zero guarded SDK imports and zero guarded fetch calls. The production-loader route was tested only with an injected local sentinel, not the live SDK.
- This does **not** establish complete mock-only isolation: if every synthetic indicator and the Node test marker are stripped, the ordinary production route remains selectable; the separate browser module `src/lib/firebase.ts` still initializes the Firebase client SDK when imported; and the test guard did not intercept every possible network API. The modified database-gated authentication test was not executed against PostgreSQL. Full production compatibility and complete outbound isolation remain unverified.

## Failure Evidence Changes and Limits

- Structured results now retain sanitized string assertion values, error messages, operators, bounded stack information, parent/child IDs, outcomes, and durations.
- The runner can write an exclusive incremental JSONL output journal in the retained run-evidence directory. Each record is synchronized to disk; complete versus partial output and process success are recorded separately. Lifecycle records are synchronized, a source-hash baseline is captured, and a successful run must pass structured summary/inventory verification. The full sanitized console output is directed outside the disposable cluster workspace.
- Redaction covers common labeled secrets, bearer tokens, URLs, email addresses, token/key patterns, user-home paths, and long number patterns. Pattern-based redaction cannot prove removal of every unlabelled secret or personal value. No claim of universal redaction completeness is made.
- Real harmless subprocess tests verified a successful journal surviving temporary workspace removal, a failed child and independent parent with retained assertions, a timeout retaining partial sanitized progress, delayed output-stream closure, evidence-creation failure preventing process startup, unexpected exit code 7, bounded output failure, corrupted/missing summary rejection, and an owned cleanup-failure simulation. A manually closed unfinished journal remained partial; an actual abrupt owner-process crash was not established by that check.
- A remaining cleanup risk was identified in `scripts/run-isolated-regression.mjs`: the cleanup-start lifecycle write occurs before the `try` that invokes `cleanupOwnedRun`. If that evidence write fails, owned cluster cleanup may not be attempted. This path remains unremediated and unqualified. No PostgreSQL cluster was started in this milestone.

## Focused Validation Blocker

The focused `tests/evidenceRetention.unit.test.mjs` run reported **11 tests: 10 passed, 1 failed, 0 skipped, 0 cancelled**, exit code 1. The failed test was `canceled child result remains a failure in retained structured evidence` at line 142. Its harmless Node subprocess failed to exit within its 5000 ms bound; `runCommand` reported `node.exe timed out after 5000 ms.` The test expected an exit-code-1 cancellation result, so its assertion failed after 5121.9188 ms. The precise reason the cancellation fixture did not exit is unconfirmed. Its temporary fixture was removed by teardown, and no active run-owned Node process was observed afterward.

Earlier narrow checks passed: Firebase/profile **8/8**, structured assertion/redaction **2/2**, and the first evidence-retention slice **6/6**. These passes do not override the later focused failure. Per the stop condition, the failed test was not repeated, and no complete offline suite, post-change production/offline web builds, or final integrated preflight was run. TypeScript/lint passed at an earlier intermediate point, before the final immutable mock and evidence changes; current full lint/build validation remains unverified.

## Changed Files

Hash-verified pre-edit backups of existing files are in `protected-backups/2026-12-27-db-isolation-hardening/` with suffixes `before-mock-isolation-stage.bak` and `before-evidence-retention-stage.bak`. Existing unrelated changes and prior reports were preserved.

| File | Original SHA-256 | Updated SHA-256 |
| --- | --- | --- |
| `src/lib/firebase-admin.ts` | `142C0FF2EEAA7147998747AD559BF2CDA20E4AE1319C590EF3F8746337ED8DD7` | `9DF14DFCCDAC94A4E57882DBCF3395FD761682DA6BF587D5726103A110B4043E` |
| `src/lib/firebaseAdminProvider.ts` | New | `9ADF0BB8CEE0A75B70A4AB6AEC215860AF25BE2EBCB352B82FA5A781E4A45704` |
| `tests/firebaseSyntheticIsolation.unit.test.mjs` | New | `5D3EFED79A282CB5F7178255D63DCE3F2F9EEE8C8039069231A52F7319531C99` |
| `tests/authentication.test.mjs` | `588F06098ED1016481B5976B62B103DCAC1131887A72326A8B71E479568CAAEF` | `B1B496D377C8698E73750F1F253260A1C2E515592D4409647039ED9CCB674A66` |
| `scripts/run-offline-regression.mjs` | `939B2BECF3E02A8C20D56348CEB3E64CC05010C53222C2F627D245A52297C276` | `F67577CC1E3C517543ECF3821573C736C9A5EC44624D09AFF5CBD3920B66628F` |
| `tests/offlineExecutionProfile.test.mjs` | `CD8DB5B86A4C90CA9C690623EE3DBF9DBFAAAEED0ACF9D745BB06D9594DD1596` | `88BEA8FB59316F2D0C096D88EA97AA936C059CEB779BE10D0788B85F264241A0` |
| `scripts/run-isolated-regression.mjs` | `D22E360DBDBF1BC070F07B6B7F5E016241DD255655A74F003D5BAD7360B3D02E` | `9688619D28E02F3A63CB4B16413F3C0F79F15D978231A8D094E79A8805571104` |
| `scripts/synthetic-test-reporter.mjs` | `53A5E10375851D7B350DD7CA10E645B70494FC2DD05F1A09BEA445F062FA4377` | `13E20FDBC42F69AE59CDF1D02EE424D9C44D25B6D73412B0EBFFFBE56485BCF9` |
| `scripts/durable-test-output.mjs` | New | `107407B27EF68443443DBBB5C16F2C5C801F6CB47C82A6293F740409D441D4B0` |
| `tests/isolatedRunnerSafety.test.mjs` | `74FE9160F81C3F974BD35D509DD3E366D2AF6BBBB00E9D1EAFFED57C5549C77B` | `511EC7FD8AE6A82E38383BA369E3E15AA7F56FFE9088F280E9D35A42F27C77A0` |
| `tests/evidenceRetention.unit.test.mjs` | New | `13DF4C073CBCDBF0A496048636CD17458F5A5F4ED8FF7AAD270E6F21158EA433` |

## Security and Cleanup

No PostgreSQL cluster was started and no PostgreSQL connection was intentionally attempted. Port 5433 remained closed; no independent run directory or runner lock remained. The original `postgresql-x64-19` service remained running with service PID 3924. No independent packet capture was collected.

The legacy markerless directory remained present without a synthetic marker; no full before/after content hash was collected. The existing APK SHA-256 remained `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`. Live account deletion remains disabled in source and returns HTTP 503 after request validation.

The guarded synthetic module tests did not import the live Admin SDK or call their guarded fetch function. No live Firebase operation, credential acquisition, real account deletion, ADB, physical-device, APK modification, deployment, or publication was intentionally performed. No original `.env` file or persistent Windows configuration was changed. The cancellation fixture's diagnostic files were removed by its test teardown; the sanitized failure summary is retained in this report.

## Readiness

| Area | Recommendation |
| --- | --- |
| Fail-closed Firebase mocking | NO-GO: Admin synthetic path improved, complete synthetic/client coverage unverified |
| Live-provider fallback prevention | NO-GO: fully stripped context can still select the production route |
| Failure-evidence retention | NO-GO: cancellation validation failed and cleanup-on-evidence-write-failure remains unresolved |
| Parent-child test-result capture | LIMITED GO for passed synthetic reporter cases; complete run unverified |
| Watchdog failure handling | NO-GO for full qualification; cancellation/timeout evidence test failed |
| Offline regression validation | NO-GO: complete post-change suite not run |
| Mandatory integrated preflight | NO-GO: final preflight not performed after focused failure |
| One controlled synthetic integrated run | NO-GO pending separately authorized remediation and successful validation |
| Controlled physical Android testing | NO-GO |
| Live Firebase integration | NO-GO |
| Live account deletion | NO-GO |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |

No further remediation or execution was performed after the focused validation failure. Further work requires explicit approval.
