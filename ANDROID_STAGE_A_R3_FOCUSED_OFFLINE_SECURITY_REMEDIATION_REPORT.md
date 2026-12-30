# Stage A-R3 Focused Offline Security Remediation

## Decision

**GO to request a second offline implementation acceptance review**, limited to the four synthetic defects and their tests. This report does not grant acceptance: an independent review must decide whether the corrections meet the approved design. The model remains synthetic-only, every result remains runtime `INCONCLUSIVE` with `liveAuthorization: false`, and all seven existing readiness gates remain **NO-GO**. Stage B1 remains **INCOMPLETE**; original canary cleanup is deferred and the canary was not accessed.

## Baseline And Scope

The [acceptance review](ANDROID_STAGE_A_R2_OFFLINE_IMPLEMENTATION_ACCEPTANCE_REVIEW_REPORT.md) and its sidecar matched `EA56AAB9DC80DBC14F4BED0BB248DB362DF93848B5B36B5CF56AF85957181CF9`. The [previous implementation report](ANDROID_STAGE_A_R2_OFFLINE_SYNTHETIC_SECURITY_MODEL_IMPLEMENTATION_REPORT.md) and its sidecar contents matched `5BC252801D02928264FC3729725201B377349917AC77AD0B4D965B0056D25ABB`; that sidecar's own hash matched `98DF3FD3CC21E6F61950B50A7D8ADB5C809F51C0A6B2069527CDA3F6E30BE634`.

The four original defects were in [STAGE_A_OFFLINE_SECURITY_MODEL.mjs](STAGE_A_OFFLINE_SECURITY_MODEL.mjs): unbounded/equality-accepting `parseStream` deadlines, missing explicit approval and wire binding, rejection retention based on reservation time, and implicit regex coercion of identifier values. Only that model and [its tests](tests/stageAOfflineSecurityModel.test.mjs) were modified. Before edits, each was copied to the new [backup directory](protected-backups/2026-12-30-stage-a-r3-offline-remediation); both backup hashes matched the original files and were reverified after testing.

| File | Original SHA-256 | Final SHA-256 |
|---|---|---|
| [STAGE_A_OFFLINE_SECURITY_MODEL.mjs](STAGE_A_OFFLINE_SECURITY_MODEL.mjs) | `06F58EB55535D9D94752366892A5BE3F6994B15EFB2973BBFC38826452B08FE7` | `40554F104230D5B25859397CF5FA245FB7726453E9F0A834C13CEE24BD353C64` |
| [tests/stageAOfflineSecurityModel.test.mjs](tests/stageAOfflineSecurityModel.test.mjs) | `4111FD51F1A842DE4C8E40022DD3234B07E3F888383F8BDC5AA41203A41FC16F` | `8AA6F18279BC3C4D094251E1887A0D71FBFB963A5418D354C69D5C8F28EACBE4` |

The backed-up originals are [model backup](protected-backups/2026-12-30-stage-a-r3-offline-remediation/STAGE_A_OFFLINE_SECURITY_MODEL.mjs.bak) and [test backup](protected-backups/2026-12-30-stage-a-r3-offline-remediation/stageAOfflineSecurityModel.test.mjs.bak), with the original hashes above. No existing ACL or ownership was modified. These ordinary backups are not a claim of protection against the owner or administrators.

## Corrections

### Deadlines

The model now consumes a branded synthetic monotonic clock fixture, with explicit event timestamps checked against injected ticks. The owner-approved **synthetic-only** maximums are 5,000 ms connection, 5,000 ms read inactivity and 30,000 ms overall. Values must be positive safe integers; oversized, fractional, non-finite, negative and non-number values fail. Deadline equality and later events are rejected, including a separate final-completion check. Clock regression, invalid tick sequences and unsafe deadline arithmetic fail closed. Individual reads do not extend the overall limit.

Tests cover the approved maximums, invalid types and values, clock regression/overflow, and one millisecond before, exactly at and one millisecond after connection, read and overall expiration. These are simulated time decisions, not approved production timeout values or an actual operating-system clock.

### Authorization And Wire Binding

A separately branded `SYNTHETIC_AUTHORIZATION_ONLY` fixture pins fixture authorization/run/session/request IDs, expected server and observer identities, protocol version `1`, operation `deviceVisibility`, a canonical fixture payload, read-only scope and synthetic issuance/expiry. The fixed versioned JSON representation has a deterministic field order and is encoded as the framed request; the received decoded request must exactly match the authorized representation before modeled completion. An extra field, whitespace/duplicate-field ambiguity, changed payload, operation, version, run/session, request or expected identity is rejected. Header version is checked independently. Authorization expiration is checked at start and final completion.

The model uses exact canonical byte-equivalent text comparison, not a digest or a signing key. It is an in-memory fixture created by a public fixture factory, not independently authenticated authority; any caller who can fabricate all expected and observed fixture values can still construct an internally consistent synthetic scenario. It does not grant a real authorization or provide authenticity against a real attacker.

### Rejected Retention

Synthetic records now preserve `reservedAtMs`, `failureAtMs` and `updatedAtMs` separately. A verified rejection transition sets its own failure time; rejected cleanup uses that transition time and the existing minimum retention. Duplicate reservations cannot reset it. If the injected clock cannot establish the failure time, the rejected fixture retains a null failure timestamp and cannot be cleaned; invalid or contradictory snapshot timestamps are rejected. Pending and interrupted records remain non-cleanable.

The in-memory ledger retains `CLEANED` tombstones and rejects reuse of run, session and authorization IDs within the modeled store, including across modeled snapshot/restart. There is no approved real-world reuse or deletion policy; indefinite bounded fixture tombstones and eventual capacity exhaustion remain conservative simulation, not an NTFS retention solution.

### Identifier Types

Run, session, request, authorization, observer, server/image, endpoint and connection fixture identifiers now require primitive canonical `fixture-` strings before regex matching or lookup. Fixture SID strings must be canonical, bounded decimal Windows-style SIDs without leading-zero or out-of-range subauthorities. Other security-sensitive fields use strict comparisons and exact object schemas; invalid numbers, booleans, null/undefined, arrays, objects, boxed strings, custom conversion values, whitespace, invalid Unicode and noncanonical values are rejected. This is input validation for synthetic fixtures, not a defense against every JavaScript proxy trap or a substitute for OS identity verification.

## Verification

Before implementation, four new focused probes were run against the original model and all four failed as expected: deadline equality and missing authorization incorrectly returned `CONSISTENT`, the failure timestamp was absent, and a coercible ID object was accepted. Probe exit code was `1`; this was the intentional pre-remediation check, not a final passing result.

After remediation, the R3-focused selection reported **32 passed, 0 failed, 0 skipped**, exit code `0`. The complete relevant offline regression, including all 118 prior tests, reported **150 passed, 0 failed, 0 cancelled, 0 skipped**, exit code `0`:

```powershell
node --test --test-concurrency=1 tests/stageAOfflineSecurityModel.test.mjs tests/stageAReadOnlyTransport.test.mjs
npm run lint
```

`npm run lint` (`tsc --noEmit`) exited `0` on the final source state. The TypeScript command does not itself prove JavaScript runtime correctness. No unexpected warnings were observed; editor diagnostics reported no errors in the two touched files. No tests were removed, weakened or excluded. The test run includes the previously approved inert temporary-file cases; no ADB executable was run.

The final model source is imported only by its test file and contains no import, subprocess, socket, network or filesystem call. Recorded hashes of the live transport, live parser integration, disabled publisher, production server and package scripts, and Android supervisor matched their pre-edit baselines. Existing live activation, parser, unsafe UI dump and protected-publication gates remain closed.

## Security Limits And Rollback

Same-privilege attackers remain within the owner-approved threat model, and future runtime observation must be independently enforced. The supplied synthetic observer, server, token, endpoint and timestamps are not independently verified Windows evidence. Actual Windows isolation, observer separation, endpoint/process provenance, handle closure and protected evidence remain unverified. Snapshot state is unauthenticated in memory; no actual durable NTFS replay protection, cross-process atomicity or crash recovery was tested. The single-threaded synthetic clock and replay model do not establish real concurrent or remote-operation behavior.

If rollback is separately authorized, compare current source hashes with the final values above and inspect for subsequent user changes. Restore only the two verified originals from the listed backups using a non-destructive, individually reviewed procedure; do not reset the worktree, alter live gates, remove historical evidence or access the canary. No rollback was performed.

## Readiness And Next Authorization

| Decision | Status |
|---|---|
| Request a second offline implementation acceptance review | **GO to request**, subject to separate authorization; remediation tests are not acceptance. |
| Request native feasibility-test authorization | **NO-GO:** OS-bound isolation, independent observer and disposable-test design remain unverified. |
| Stage B2 execution | **NO-GO:** real isolation, provenance, independent completion and handle closure remain unverified. |
| Request device-preflight authorization | **NO-GO:** actual ADB/server identity and bounded live transport remain unverified; live gate remains closed. |
| Request physical lifecycle-test authorization | **NO-GO:** preflight, watchdog, safe capture and independent audit evidence are not accepted. |
| Protected evidence publication | **NO-GO:** protected NTFS, durable replay and independent completion remain unverified. |
| Live Firebase integration | **NO-GO:** separate isolation, credential and provider review remains necessary. |
| Application publication | **NO-GO:** physical, security, live integration and release requirements remain incomplete. |

**Minimum next authorization:** an independent, read-only second offline acceptance review of these four corrections and the added tests. Any live endpoint, OS-native test, protected storage, ADB or physical device action requires separate later authorization. No such action occurred or is authorized here.

The final report SHA-256 is recorded and verified in the adjacent [checksum sidecar](ANDROID_STAGE_A_R3_FOCUSED_OFFLINE_SECURITY_REMEDIATION_REPORT.md.sha256.txt); embedding its own hash in this report would change the bytes being hashed.