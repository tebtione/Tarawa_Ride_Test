# Android Secure Evidence Capture Implementation Report

## Architecture Decision Before Implementation

The selected host-side architecture is a fail-closed, in-memory schema for narrowly scoped operator visual attestations. It accepts no free-form evidence text and does not claim independent device or audit provenance. The existing unsafe UI dump remains disabled. No physical capture, screenshot, diagnostic log, protected publication or final acceptance record is enabled by this architecture.

The existing offline cancellation diagnostic can display structured synthetic browser-storage records, but operator transcription is an attestation, not an independently authenticated export. Independent proof of internal state, persistence, duplicate-event absence and financial effects remains unverified. A trustworthy collector may require separately authorized application changes or an independently validated host-side alternative; neither Android changes nor APK rebuilds are authorized in this session.

Protected atomic publication is not assumed: the existing ACL preflight does not establish effective-access isolation, protect every parent against reparse races, or prove that a new file and its final link retain the required NTFS protections. Until these controls and interruption behavior are independently established, any publication capability must remain blocked. In-memory validation alone cannot establish physical acceptance.

Alternatives considered: unrestricted UI dumps and raw screenshots are rejected because they may persist sensitive data; regex-redacted logs are not a complete privacy boundary; structured diagnostics viewed by the operator are useful for a preliminary attestation but not independent audit proof; an allowlisted, authenticated, no-raw-file collector and verified protected atomic publication remain a future design requiring separate authorization and validation. The approved APK remains unchanged in this local investigation.

## Physical Acceptance Evidence Coverage

All physical criteria are **NOT TESTED**. `O` means an operator visual attestation, restricted to an allowlisted criterion and outcome with no free text; `D` means operator viewing of the existing synthetic audit diagnostic. Neither is independent device evidence. `None` means no sufficient approved evidence source has been established. Any eventual publication remains blocked pending NTFS and integrity verification.

| Criterion | Source | Verification method and security | Operator | Independent | Remaining limitation |
|---|---|---|---|---|---|
| Application startup | O | Visual startup attestation; enum-only | Yes | No | Errors or hidden calls cannot be ruled out |
| Status-bar icons and safe-area layout | O | Visual attestation; enum-only | Yes | No | No independently reviewed image |
| Sticky header behavior | O | Visual scroll attestation; enum-only | Yes | No | Layout cannot be independently replayed |
| Home, Activity and Account navigation | O | Visual navigation attestation; enum-only | Yes | No | Does not establish internal state |
| Navigation scroll reset | O | Visual return-position attestation; enum-only | Yes | No | No independent measurement |
| Pickup and destination text layout | O | Visual clipping attestation; enum-only | Yes | No | No independent image |
| Utah County synthetic ride setup | O | Visual selection attestation; enum-only | Yes | No | Does not prove internal setup |
| Synthetic fare and route display | O | Visual attestation; enum-only | Yes | No | No independent route computation |
| Simulated payment labeling | O | Visual label attestation; enum-only | Yes | No | Label does not prove no transaction |
| Driver availability | O | Visual state attestation; enum-only | Yes | No | Does not independently prove driver state |
| Route-progress consistency | O | Visual comparison attestation; enum-only | Yes | No | No independent route state |
| Ride cancellation | O | Visual confirmation attestation; enum-only | Yes | No | Confirmation does not prove audit durability |
| Cancellation audit identifier | D | View structured diagnostic without raw dump | Yes | No | No trusted export or independent source |
| Cancellation audit timestamp | D | View structured diagnostic without raw dump | Yes | No | Timestamp is operator-observed only |
| Cancellation event count | D | View structured diagnostic without raw dump | Yes | No | Count is operator-observed only |
| Persistence after application restart | D | Compare visible diagnostics before/after restart | Yes | No | Does not independently prove persisted state |
| Prevention of duplicate cancellation events | D | Compare visible diagnostic counts | Yes | No | No independent store inspection |
| Cancelled, SIMULATED and NOT PAID status | O | Visual attestation; enum-only | Yes | No | Labels do not prove financial state |
| Unchanged driver wallet balance | O | Visual before/after attestation; enum-only | Yes | No | No independent ledger verification |
| Absence of real financial transactions | None | No sufficient authorized evidence source | Yes | No | Cannot be established from UI labels |

## Executive Summary

**NO-GO for host-side evidence security acceptance and offline evidence publication.** The implemented code is an in-memory operator-attestation schema, not a complete secure collector or publisher. It explicitly blocks every publication request. It does not integrate with the watchdog or independently authenticate physical observations.

**NO-GO for requesting physical evidence-mechanism validation, full physical ride lifecycle validation, integrated live testing, and application publication.** No physical Android device commands were executed. No application was launched, stopped, installed, updated or uninstalled; no APK was rebuilt; and no application data or device settings were changed.

## Previous Containment And Root Cause

The verified previous report documented that the old `dumpUi` operation created raw XML on the device and pulled it to a host file before attempting sanitization. Its regex sanitizer and failure cleanup did not establish privacy. The prior remediation disabled that operation and introduced a structural XML sanitizer without enabling capture. The disabled action and the existing watchdog implementation were left unchanged in this session.

## Local Implementation

- `scripts/physical-visual-evidence.mjs` accepts only plain data objects with exactly `criterion` and `outcome`, selected from fixed visual-criterion and outcome allowlists. It rejects extra fields, accessors, unexpected types, nested content, oversized strings and unsupported values with a fixed error.
- A session creates a random UUID run identifier. Each in-memory observation has a random UUID evidence identifier, canonical UTC timestamp and fixed `operator_attestation` provenance. Records contain no free-text application data. Validation checks exact fields, allowed values, UUID formats, UTC syntax and calendar validity, run matching and duplicate evidence identifiers within a batch. Evidence IDs are also checked for duplicates within a live session.
- UUID uniqueness is not established across all processes or historical storage; UTC syntax is checked, but clock trust and timestamp freshness are not. Observations are attestations only, not verified audit records, an acceptance result or an independently authenticated device measurement.
- `publishVisualEvidence` always throws a fixed error before inspecting a destination, creating a temporary file or publishing anything. Thus it does not overwrite historical evidence or output an acceptance record. It also does not implement unique persistent identifiers, NTFS ACL verification, atomic publication, interrupted-publication recovery or cleanup. Those controls remain blockers, not passed guarantees.
- No raw input is intentionally sent to console or logs by this module. The tests use synthetic sentinels. JavaScript heap, operating-system paging and process memory are not proven free of sensitive remnants; callers must not pass raw evidence or log rejected objects. No screenshot or diagnostic-log privacy guarantee is claimed.
- This module is not integrated into a physical run, makes no ADB calls, and does not authorize or supervise device activity. Existing watchdog behavior was not weakened or modified. A later real collector must independently enforce watchdog, transport, isolation, provenance, ACL and completion requirements.

## Source And Artifact Integrity

| File | Original SHA-256 | Current SHA-256 |
|---|---|---|
| `scripts/physical-visual-evidence.mjs` | Not applicable: new file | `DFE6D4759F4AACD1F4D0E4F58156730C9F4CC09AD86C16405D31D282FB297409` |
| `tests/physicalVisualEvidence.test.mjs` | Not applicable: new file | `CD463231C4CDE4F59E2632423BCA3B7E0837BC5F3E63C45D5BD181B8C8135582` |
| `ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs` | `02D0247B51E4FEF217A293B7006B56FBF4658EF06586D07ED9F7FE4288AC45BD` | `02D0247B51E4FEF217A293B7006B56FBF4658EF06586D07ED9F7FE4288AC45BD` |

The only implementation files created in this session are the new host-side module and its new test file. No existing source file required a backup or modification. No ACL was changed and no historical evidence was deleted. The supervisor was already modified by the prior containment milestone; its hash matches that milestone.

All three supplied reference report hashes matched: remediation `49EB3B4D4B12CF2900B1A57F82A078207093746782DF2680DA7FA9E0398B7C55`, stopped physical validation `AECD1BA3D28E2103B1F73E7E15E5952FB7DE2C23E707CE3088F8C3A74AE57FD4`, and USB readiness `029C7B6E8FE014349839C1D424B990E090952D796A14035A9562665A9050ABE2`.

## Offline Verification

| Check | Result |
|---|---|
| New in-memory schema and publication-denial tests | 6 passed, 0 failed, 0 skipped. |
| Combined visual schema, Android watchdog, persistence, retention and cleanup tests | 74 passed, 0 failed, 0 skipped. Existing watchdog and persistence cases used fixtures and mocked processes; they are not validation of a physical collector or NTFS publication. |
| Full serial offline synthetic regression | 387 tests: 381 passed, 0 failed, 6 skipped, 0 cancelled. Run ID `4ed56a6f-40aa-4914-91a4-73bd4a9669c8`; structured evidence is under `.tarawa-run-evidence/4ed56a6f-40aa-4914-91a4-73bd4a9669c8/`. |
| TypeScript and script syntax | `npm run lint` passed; `node --check` passed for both new files. |

The new tests cover valid attestations, unexpected fields, malformed and oversized object input, synthetic sensitive and encoded values, nested content, unauthorized sources, invalid run and evidence identifiers, duplicate evidence identifiers, malformed timestamps, concurrent publication denial, incomplete requests, preservation of a synthetic historical file and no sentinel output to stdout or stderr. They do not prove physical observation, storage protection, watchdog integration or absence of all possible memory leakage.

ACL/permission failure, actual atomic publication failure, interrupted publication, physical transport timeout, device process termination, publisher cleanup failure and protected-file concurrency remain **NOT TESTED for this implementation**: its publisher performs no storage or transport operation. Existing separate mock fixtures exercise analogous failure cases for other code, but cannot establish these properties for a future evidence publisher. The no-output denial is not a successful publication test.

## Skipped Tests

The offline profile deliberately disables database and Firebase integration; none of the six skips is a pass. These skips do not prevent evaluation of the isolated in-memory schema, but they leave the named integration behaviors unverified and cannot support integrated acceptance.

| Skipped test | Reason | Acceptance impact |
|---|---|---|
| Isolated PostgreSQL deletion saga, recovery, and multi-process enforcement | Offline profile disables database deletion tests. | Blocks a current-run claim about that database workflow. |
| Isolated project-scoped Firebase authentication and migrations | Offline profile disables isolated authentication tests. | Blocks a current-run Firebase integration claim. |
| Rehearsal database is locked to port 5433 | Offline profile disables rehearsal database tests. | Database isolation was not re-established by this run. |
| New passenger provisioning creates only passenger, link and audit in rehearsal | Offline profile disables rehearsal database tests. | Provisioning behavior was not re-established by this run. |
| Existing email provisioning returns no account and creates no mapping | Offline profile disables rehearsal database tests. | Existing-email behavior was not re-established by this run. |
| Identity approval is transactional and denies unauthorized passenger reviewers | Offline profile disables rehearsal database tests. | Transactional authorization was not re-established by this run. |

The supplied integrated rehearsal baseline of 360 passed, 0 failed, 0 skipped was not rerun or independently verified. It is not replaced by this separate offline run.

## APK Inspection

The approved local APK remains 18,059,264 bytes with SHA-256 `C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803`. Local Android SDK build-tools 36.0.0 `aapt` inspection reports package `com.tarawaride.app.offline`, versionName `1.0`, versionCode `1`, minSdk 26 and targetSdk 37.

The packaged manifest lists CAMERA, READ_MEDIA_IMAGES, READ_EXTERNAL_STORAGE with maxSdk 32, and the package-scoped dynamic receiver permission. It lists no network, Wi-Fi state, Bluetooth or location permissions, matching the prior offline synthetic requirement. This inspection did not install, launch or rebuild the APK.

## Remaining Blockers And Recommendations

1. **Host-side evidence security implementation acceptance: NO-GO.** The in-memory prototype cannot collect independently authenticated device or audit state and has no watchdog integration.
2. **Offline evidence publication acceptance: NO-GO.** Publication is disabled; verified NTFS effective access, parent/reparse safety, no-overwrite atomic commit, crash durability and cleanup have not been established.
3. **Request narrowly scoped physical evidence-mechanism validation: NO-GO.** There is no approved secure collector or publisher to validate; screenshot and diagnostic-log privacy also remain unresolved.
4. **Request full physical ride lifecycle validation: NO-GO.** Required audit, persistence and financial evidence are not independently verifiable through the implemented prototype.
5. **Integrated live testing: NO-GO.** Offline fixtures do not authorize or establish live-service readiness.
6. **Application publication: NO-GO.** Physical acceptance and integrated readiness remain incomplete.

The host-only schema does not require an APK rebuild and the approved APK remains unchanged. If a trustworthy independent audit collector cannot be supplied by a separately validated host-only mechanism, a proposed application-side allowlisted collector and new APK may be needed. That would require separate authorization, source review, a build and device validation; none was performed here. Await explicit authorization before any physical Android operation.