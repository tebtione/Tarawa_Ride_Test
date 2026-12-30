# Android Protected Synthetic Evidence Publication Report

## Architecture And Trust Boundaries

The operator-attestation schema is an in-memory allowlist. It does not authenticate physical observations or independently establish application state. Its `publishVisualEvidence` entry point remains disabled for physical and synthetic records. Existing offline owner-side fixtures demonstrate checksummed staging and mock publication, but their verifier callbacks are caller-provided claims, not a separately authenticated completion authority.

The existing NTFS ACL preflight does not establish effective access for all principals or race-free parent and reparse-point handling, and explicitly reports `unprivilegedDenied=false`. The separate restricted-process observer is bound to another probe, process identity and approval flow; it is not an authenticated independent completion channel for this evidence publisher. These components cannot be connected safely by treating their output or caller callbacks as proof.

## Proposed State Model

This is a proposed model, not an enabled publisher. A future validator may grant `VALIDATED` only after a bounded allowlisted schema and provenance checks. An ACL-bound publisher may grant `STAGED` after protected no-overwrite staging and checksum verification, then `PUBLISHED_PENDING_COMPLETION` after atomic publication. Only a separate trusted observer, bound to the exact run and operating-system process instance, could authorize `ACCEPTED`, after independently observing successful completion and verified cleanup. Missing or unverifiable observation is `INCONCLUSIVE`; nonzero exit, checksum or identity mismatch, timeout or write failure is `FAILED`; interruption is `INTERRUPTED`; verified cleanup failure is `CLEANUP_FAILED`. None of those terminal states is acceptance.

A complete-looking or checksummed file and a `COMMITTED` result from a synthetic fixture cannot independently authorize acceptance. Actual use would also require immutable run claims, protected persistent ACLs and reparse-safe object binding, replay prevention, independently verified watchdog and cleanup, and validation of crash recovery and NTFS semantics. Until then publication remains disabled.

## Executive Summary

**NO-GO for protected synthetic publication and independent completion verification.** The current components cannot establish the required trusted completion and NTFS boundaries. No new publisher or acceptance path was enabled, and `publishVisualEvidence` remains disabled. The scoped implementation is one regression test against the existing mock supervisor and disabled gate; it does not implement the requested protected publisher.

The new synthetic test aborts immediately after an existing mock supervisor's atomic rename. A `.committed` fixture artifact remains, yet the physical publication function still rejects the result. This demonstrates why artifact presence cannot establish acceptance; the test does not prove a real restricted process, protected directory or independently observed completion.

No physical Android device commands, app launches or force-stops, APK installations, updates, uninstalls or rebuilds, Android source changes, application data clears, device settings changes, live Firebase operations, production database operations, real GPS or payments were performed. Historical evidence was not deleted.

## Previous Blockers And Component Review

- The previous milestone disabled UI dumping because raw hierarchy data was persisted before sanitization. The UI-dump action remains disabled.
- The host visual schema accepts only bounded allowlisted operator attestations in memory. It does not authenticate provenance, verify application state, integrate a watchdog or publish evidence.
- `tests/offlineEvidenceCoordinator.mjs` uses exclusive staging, file sync and a no-overwrite hard link in synthetic fixtures. On interruption after the link it returns blocked even though a complete-looking file can remain. Its sender, receiver and cleanup outcomes are caller-supplied callbacks and it has no verified NTFS effective-access boundary.
- `CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs` uses mockable directory, parent, child, isolation and cleanup callbacks, a run claim, pending directory, SHA-256 envelope and rename. It can recover `COMMITTED` from file contents and, following a rename, does not independently observe that the publisher later exited normally. Its fixture tests validate mock logic, not the identity or exit of a real restricted publisher. `COMMITTED` must not be interpreted as `ACCEPTED`.
- `OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1` checks a fixed directory, owner identity and selected ACL conditions but does not prove all effective rights, bind every operation to verified non-reparse handles, or run the separate restricted negative-access test. Its own output records `unprivilegedDenied=false`.
- `WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1` observes a specific separately approved restricted synthetic probe using process creation time, SID, executable and arguments. It is not integrated with this evidence run and does not attest this publisher's completion or cleanup. Reusing its assertions as an independent result would cross the trust boundary.

## Implementation And Source Integrity

Only `tests/physicalVisualEvidence.test.mjs` was modified, to add the mock post-rename interruption and disabled-publication regression. The existing publisher, owner-side candidate, ACL scripts and Android watchdog were not modified. No physical publication path or synthetic acceptance implementation was enabled because the required independent verifier and protected storage boundary are absent.

| File | Original SHA-256 | Current SHA-256 |
|---|---|---|
| `tests/physicalVisualEvidence.test.mjs` | `CD463231C4CDE4F59E2632423BCA3B7E0837BC5F3E63C45D5BD181B8C8135582` | `05580FF53E6EA88A3E8A6B9841002478FC8A1A23E962787AB73113FF8BDEA2D9` |
| `scripts/physical-visual-evidence.mjs` | `DFE6D4759F4AACD1F4D0E4F58156730C9F4CC09AD86C16405D31D282FB297409` | `DFE6D4759F4AACD1F4D0E4F58156730C9F4CC09AD86C16405D31D282FB297409` |
| `CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs` | `F8D269DD0933AE020ABFD88E918F2B1930C277DDC9B4E9C825F6A348E2417348` | `F8D269DD0933AE020ABFD88E918F2B1930C277DDC9B4E9C825F6A348E2417348` |
| `ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs` | `02D0247B51E4FEF217A293B7006B56FBF4658EF06586D07ED9F7FE4288AC45BD` | `02D0247B51E4FEF217A293B7006B56FBF4658EF06586D07ED9F7FE4288AC45BD` |

The original test was copied and hash-verified under `protected-backups/2026-12-29-publication-completion-regression/`. That directory inherited the existing `Everyone` deny `DeleteSubdirectoriesAndFiles` rule and owner, SYSTEM and administrator allow rules. No ACL was changed. The displayed ACL is not a full effective-access audit.

## Independent Completion And Resolution

**Not implemented or verified for this flow.** A safe implementation needs a separately trusted supervisor that binds a retained process handle and operating-system process identity to the exact run, approved executable and start time; independently observes successful exit; checks watchdog, deadline and run-owned cleanup; and records a durable completion attestation bound to the exact published digest. A publisher-controlled callback, self-reported flag or file checksum alone is insufficient. Crash recovery must never promote a pending artifact without that independent attestation.

The storage boundary also needs a separately approved protected NTFS destination, effective-access and restricted-token negative tests, verification of ownership and every relevant parent/reparse boundary using race-resistant object handles, atomic no-overwrite publication, persistent replay claims, staged and final SHA-256 verification, and failure/cleanup testing. A synthetic-only implementation must remain unable to publish physical evidence or authorize device activity. These are proposed requirements, not properties established in this session.

## Offline Regression

| Check | Result |
|---|---|
| New post-rename interruption regression | 1 passed, 0 failed, 0 skipped. The real filesystem operation used a local synthetic fixture and all process/ACL outcomes were mocked. |
| Combined visual evidence, Android watchdog, owner supervisor, mock persistence, process-identity, interruption and cleanup tests | 98 passed, 0 failed, 0 skipped. |
| Full serial offline synthetic regression | 388 tests: 382 passed, 0 failed, 6 skipped, 0 cancelled. Run ID `d585c40f-0fbd-46e2-9d4e-3d3ef53ab7a5`; structured evidence is under `.tarawa-run-evidence/d585c40f-0fbd-46e2-9d4e-3d3ef53ab7a5/`. |
| TypeScript and script syntax | `npm run lint`, `node --check` for the modified test and host module, and PowerShell parser checks for the ACL, restricted observer and owner supervisor scripts passed. PowerShell scripts were parsed, not executed. |

Existing mock tests cover accepted allowlisted in-memory records, extra fields, unauthorized source labels, malformed and oversized inputs, synthetic sentinels, nested or encoded values, invalid IDs and UTC timestamps, duplicate records, mocked directory-verification failure, concurrency at the disabled gate, overwrite denial in fixtures, committed-file corruption, mocked disk/link failures, interruption, nonzero exits, watchdog failure, process identity mismatch/PID-reuse checks, cleanup failure, historical fixture preservation, and disabled UI dump and physical publication. Their synthetic `COMMITTED` result is not an accepted real run. Positive fixture publication does not establish protected production publication.

Actual protected-directory effective access, approved-destination enforcement for a new publisher, reparse and path-race rejection, real atomic/no-overwrite and crash-durability semantics, staged tamper and post-commit recovery under a trusted observer, independently verified completion, real cleanup failure and live watchdog integration are **NOT TESTED**. No enabled publisher exists on which to test them. Mock permission or ACL callbacks do not prove NTFS protection. The local temporary-directory ACL displayed only operator, SYSTEM and administrator allow rules and no reparse flag for that directory; no comprehensive effective-access or ancestor race test was performed.

## Skipped Tests

The six skipped cases are unchanged from the prior offline baseline. They are not passes and leave their integration behaviors unverified; they do not themselves invalidate the isolated mock checks but cannot support live or database acceptance.

| Skipped test | Reason | Impact |
|---|---|---|
| Isolated PostgreSQL deletion saga, recovery, and multi-process enforcement | Offline profile disables database deletion tests. | Database workflow not verified in this run. |
| Isolated project-scoped Firebase authentication and migrations | Offline profile disables isolated authentication tests. | Firebase integration not verified in this run. |
| Rehearsal database is locked to port 5433 | Offline profile disables rehearsal database tests. | Rehearsal isolation not verified in this run. |
| New passenger provisioning creates only passenger, link and audit in rehearsal | Offline profile disables rehearsal database tests. | Provisioning not verified in this run. |
| Existing email provisioning returns no account and creates no mapping | Offline profile disables rehearsal database tests. | Existing-email behavior not verified in this run. |
| Identity approval is transactional and denies unauthorized passenger reviewers | Offline profile disables rehearsal database tests. | Transactional authorization not verified in this run. |

The supplied integrated rehearsal baseline of 360 passed, 0 failed and 0 skipped was not rerun or independently verified. The current offline run is a different profile.

## Physical Evidence Coverage

The prior 20-criterion coverage matrix remains unchanged and all physical behavior remains **NOT TESTED**. Operator-only enum attestations could describe startup, navigation, layout, Utah synthetic setup, fare/route labels, cancellation, simulated-payment labels, visual wallet comparison and route progress, but the current function publishes none of them and they are not independent device observations. The existing on-screen synthetic audit diagnostics can show an identifier, timestamp, count and before/after state to an operator; visual transcription cannot independently prove durable audit records or absence of duplicate events. Labels and visible wallet balances cannot prove absence of real transactions.

If no independently validated host-only read channel can access the required state without raw evidence persistence, a minimal separately authorized application interface would need to emit only a bounded, allowlisted synthetic audit snapshot containing the current synthetic ride identifier, cancellation event identifier and UTC timestamp, event/duplicate counts and a run-bound before/after state, without free text, credentials, real locations or payment details. It would require authenticated provenance, replay protection, watchdog integration and separate review; it would not itself prove real financial transaction absence. Such a change could require an APK rebuild and installation, neither authorized or performed here.

## APK And Reference Integrity

The approved local APK remains 18,059,264 bytes with SHA-256 `C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803`. Local SDK build-tools 36.0.0 `aapt` reports package `com.tarawaride.app.offline`, versionName `1.0`, versionCode `1`, minSdk 26 and targetSdk 37. The manifest lists CAMERA, READ_MEDIA_IMAGES, READ_EXTERNAL_STORAGE with maxSdk 32 and the package-scoped dynamic receiver permission, with no network, Wi-Fi state, Bluetooth or location permissions listed.

The supplied report checksums all matched: secure evidence implementation `0FB32743E0316591825941B9827A0745CB165AAB6E1062CAF44B2791B4012B10`; UI-dump remediation `49EB3B4D4B12CF2900B1A57F82A078207093746782DF2680DA7FA9E0398B7C55`; stopped physical validation `AECD1BA3D28E2103B1F73E7E15E5952FB7DE2C23E707CE3088F8C3A74AE57FD4`; USB readiness `029C7B6E8FE014349839C1D424B990E090952D796A14035A9562665A9050ABE2`.

## Recommendations

1. **Host-side evidence validation acceptance: NO-GO.** Allowlisted mock validation passes, but provenance is self-asserted and physical evidence is not authenticated.
2. **Protected synthetic evidence publication acceptance: NO-GO.** No new protected publisher is enabled or verified.
3. **Independent completion verification acceptance: NO-GO.** The existing callback-based fixtures and separate restricted observer do not independently attest this flow.
4. **Request narrowly scoped physical evidence validation authorization: NO-GO.** There is no accepted secure collection and publication mechanism to validate.
5. **Request full physical ride lifecycle testing authorization: NO-GO.** Independent audit, persistence and financial evidence remain unavailable.
6. **Integrated live testing: NO-GO.** Offline mocks and skipped integration tests do not establish live-service readiness.
7. **Google Play and Apple App Store publication: NO-GO.** Physical and integrated acceptance remain incomplete.

Next, design and independently review the process-bound completion observer and protected NTFS publication boundary described above; retain the disabled physical gates. No APK rebuild is needed for the test-only change in this session. Await explicit authorization before any physical device operation.