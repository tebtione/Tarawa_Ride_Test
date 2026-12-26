# Cross-Session Synthetic Rehearsal Completion Report

Date: 2026-12-26

## Status

**Synthetic rehearsal PASSED. Live Firebase authorization remains NO-GO.**

The real cross-session synthetic process, owner supervisor, run-ID claim and permanent evidence file were successfully verified. This is offline synthetic evidence and is not Firebase execution evidence.

## Evidence Verification

Evidence path:

```text
C:\TarawaRehearsal\supervisor-evidence\37494459-94c8-4cca-bb1f-5e4021b9fd92.committed\evidence.json
```

Verified fields:

- file size: 852 bytes
- payload state: `OFFLINE_SUPERVISOR_COMPLETE`
- commit state: `COMMITTED`
- run ID: `37494459-94c8-4cca-bb1f-5e4021b9fd92`
- commit run ID matches payload run ID
- payload SHA-256: `91C1BAC462DEBE457C3B442A844411018F06DF97FF1D58E64616285363A9EBA6`
- recalculated payload SHA-256 matches the committed metadata
- evidence file SHA-256: `BB4D57BB4D341F81C591C3497648FE9873173F2F056B0CE950BD2B278BBEB986`
- live Firebase authorization: `false`

## Process Verification

Evidence payload fields:

- process ID: `9288`
- owner identity: `SALUT\tebak`
- restricted identity: `SALUT\TRRehearsal`
- restricted SID: `S-1-5-21-2370088039-1672668210-2177582017-1004`
- executable: `C:\Program Files\PowerShell\7\pwsh.exe`
- process start: `2026-12-26T02:17:23.6076362Z`
- process completion: `2026-12-26T02:18:24.5326551Z`
- exit code: `0`
- synthetic child status: `SUCCEEDED`
- credential artifacts: `CLEAR`
- verifier processes: `CLEAR`
- run claim: `RETAINED_TOMBSTONE`

PID 9288 was checked independently and is absent after completion. No process matching the synthetic probe command line or evidence path remains. A separate restricted PowerShell session process is present but is not identified as the synthetic probe or verifier.

## Hash and Approval Verification

- approved supervisor hash: `56D7CA8ACD92AFD3712193FD35E235D41D1EDB6073C7C9B5E302274CD5723276`
- actual supervisor hash: matches
- approved staged probe hash: `C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306`
- actual staged probe hash: matches
- evidence payload probe hash: matches staged probe hash

A separate explicit operator approval was supplied in the conversation before the timed synthetic run. The evidence payload does not contain an approval fingerprint or approval artifact ID. The run is therefore evidence that the synthetic execution occurred, but no persistent approval manifest was independently created in this verification.

## Claim and Evidence State

- run claim: `OFFLINE_SYNTHETIC_SUPERVISOR_ONLY`
- claim run ID: `37494459-94c8-4cca-bb1f-5e4021b9fd92`
- claim exists alongside the committed run
- no pending or stale evidence entry was found
- the claim and committed run ID match

## Evidence ACL State

Evidence root:

- owner: `SALUT\tebak`
- inheritance protected: `True`
- four rules: restricted deny, SYSTEM allow, Administrators allow, owner allow

Committed run directory:

- owner: `BUILTIN\Administrators`
- inheritance protected: `False`
- inherited four-rule ACL set

Evidence file:

- owner: `BUILTIN\Administrators`
- inheritance protected: `False`
- same four-rule ACL set

This is consistent with inherited NTFS ACL propagation under the elevated owner process. It must remain unchanged. The restricted account retains no write/modify/delete/control rights in the committed ACL summary.

## Remaining Firebase Blockers

The synthetic success resolves Windows process, SID, JSON, exit and evidence-persistence integration for this workflow. It does not authorize or verify Firebase credentials.

Remaining blockers:

1. Dedicated rehearsal service-account impersonation effectiveness is unverified.
2. A short-lived, keyless credential delivery mechanism is not independently proven in an approved process identity.
3. Restricted negative access to owner ADC and project credentials remains to be performed.
4. Google-provider browser login and owner mapping remain unperformed.
5. OAuth authorized origins remain unchanged.
6. Live token revocation propagation remains inconclusive.
7. Refresh-token and ID-token rejection behavior require a controlled conclusive retest.
8. `firebaseauth.users.get/update/delete` permissions and exact custom-token signing needs remain to be approved separately.

## Next Controlled Firebase Plan

### Phase 1 — Separate credential readiness

- Approve and create or select one dedicated Firebase rehearsal service account.
- Grant only lookup/update permissions required for verify/disable testing.
- Keep deletion and custom-token signing privileges absent unless separately approved.
- Verify impersonation and short-lived token issuance without private keys.
- Deliver the token only in memory to the restricted process.
- Verify no owner ADC, private key or database credential is inherited or accessible.

### Phase 2 — Isolated browser test

- Configure only the isolated rehearsal app and port 3001.
- Use `127.0.0.1:5433` and `tarawa-ride_rehearsal_test` only.
- Add localhost OAuth origins only if approved.
- Use a disposable Google-authenticated test identity.
- Confirm UID, project audience and issuer.
- Confirm owner mapping remains denied unless separately approved.

### Phase 3 — Conclusive revocation test

- Create a fresh disposable user.
- Issue a token, wait at least 60 seconds, then revoke refresh tokens.
- Poll verify-with-revocation for 60-120 seconds.
- Separate disable and deletion tests.
- Retain only sanitized UID fingerprint and timestamps.

### Phase 4 — Permanent Firebase evidence

- Use an explicit approval manifest with owner identity and separate reviewer.
- Bind evidence to project ID, service account fingerprint, run ID and hash.
- Persist only sanitized result fields.
- Keep live Firebase mutation disabled until each stage is separately approved.

## Recommendation

**GO for offline development and application/mobile preparation.**

**NO-GO for live Firebase credential setup, browser authentication, revocation testing, app startup, database cutover or identity migration.**

Those steps require separate owner approval and a dedicated credential/isolation procedure. The cross-session synthetic rehearsal is complete and validated; it is not evidence of Firebase security or live credential readiness.
