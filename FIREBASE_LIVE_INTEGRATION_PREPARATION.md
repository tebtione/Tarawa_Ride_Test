# Firebase Live Integration and Owner Bootstrap Preparation

Status: prepared, not approved for live execution.

## Confirmed read-only Firebase findings

- Active Google principal: the authenticated account used for read-only Cloud and Firebase checks.
- Active Google Cloud project: `tarawa-ride-web-test`.
- New project: `tarawa-ride-web-test`, project number `918277182333`, lifecycle state `ACTIVE`.
- Old project: `phat-gamma-bg33w`.
- Both projects have Identity Toolkit, Secure Token and Firebase APIs enabled.
- The new project principal roles include `roles/firebaseauth.admin`, `roles/firebase.managementServiceAgent`, `roles/firebase.sdkAdminServiceAgent`, `roles/iam.serviceAccountTokenCreator`, and `roles/owner`.
- Read-only `listUsers(1)` passed for both projects.
- Read-only lookup in the new project successfully returned `auth/user-not-found` for a deliberately nonexistent synthetic email.
- New-project revoke/disable/delete permissions are not claimed as confirmed merely from IAM role presence. Live mutation capability is unverified until separately approved test operations run.
- Old-project mutation is not approved or recommended. Read-only access does not imply that old-project user deletion or revocation should be attempted.

## Proposed disposable Firebase test identity

Before creation, obtain explicit approval for all operations in this section.

1. Create one disposable user only in `tarawa-ride-web-test` using a controlled synthetic email and no real personal data.
2. Do not grant owner, administrator or driver privileges.
3. Use an isolated canonical PostgreSQL UID in a rehearsal database and no original database credentials.
4. Obtain one genuine Firebase-issued ID token through the Google provider for this synthetic account.
5. Verify: trusted project, audience, issuer, Google provider, verified email, UID, expiration and revoked/disabled checks.
6. Attempt a genuine old-project token only if an independently authorized existing session can provide it without exposing or persisting it. No person else's token may be used.
7. Test revoked token rejection only after separately approved user creation and with immediate cleanup.
8. Test disabled account rejection only after separately approved disable and re-enable or deletion cleanup.
9. Test deletion only after separately approved delete permission validation.
10. Cleanup sequence: disable if needed, revoke refresh tokens, remove identity mappings, delete only that synthetic Firebase UID, delete synthetic canonical database data and audit records, and verify no remnants remain.

## Genuine token verification plan

- Do not persist raw tokens in files, Git or logs.
- Capture only pass/fail and cryptographic claim validation categories.
- Wrong-project token test: audience and issuer must belong to `phat-gamma-bg33w` and verification against `tarawa-ride-web-test` must reject it.
- New-project token test: audience and issuer must match `tarawa-ride-web-test`, provider must be Google, email must be verified and Firebase signature/revocation checks must pass.
- Expired token test: must fail even if signature is valid.
- Revoked token test: requires live Firebase-issued test user and approved revocation operation.
- Disabled token test: requires live Firebase-issued test user and approved disable operation.
- Missing genuine old-project token is a limitation, not a security failure. RSA-signed wrong-project, wrong-issuer and expired fixtures plus read-only old-project access provide equivalent project-separation evidence for a controlled test cutover, but not live Firebase revocation evidence.

## Secure owner bootstrap procedure

No owner mapping or owner role change is implemented as a public endpoint.

1. Identify exactly one existing canonical owner UID and one existing owner role in the active database read-only. The report must identify a fingerprint, never PII or UID in normal output.
2. Obtain explicit owner approval through an independent out-of-band channel.
3. Create or identify a separate synthetic reviewer/cutover operator account in PostgreSQL for audit purposes.
4. Sign in to the new Firebase project with the genuine owner identity.
5. Verify the fresh Firebase token: project, audience, issuer, Google provider, email verification and UID.
6. Independently verify that the Firebase UID belongs to the approved owner through evidence not based solely on email match.
7. Start a database transaction that locks the project/UID mapping, verifies exactly one canonical owner, rejects duplicate owner mappings and rejects self-approval.
8. Insert the mapping, update the approval request, write audit evidence fingerprint and preserve the canonical owner UID and owner role. Do not promote a passenger or alter another account.
9. Revoke only the bootstrap operator session after approval and verify owner login against the canonical UID.
10. Do not create or approve a second owner mapping.

Synthetic owner bootstrap tests pass for exactly-one-owner, separate-approval, trusted-project and self-approval conditions. No owner mapping exists in rehearsal or production.

## Isolated browser integration plan

- Use port 3001 only after a fresh listener check. Port 3001 is currently free.
- Run a separate application process outside the active application lifecycle, using only the rehearsal PostgreSQL URL on 127.0.0.1:5433.
- Use a new random session secret, not `AUTH_SESSION_SECRET`, and never copy it into Git or the active environment.
- Do not copy active database credentials or real Stripe credentials.
- Disable real rides, payments and external side effects.
- Firebase authorized origins must be configured separately before browser Google sign-in. No Firebase configuration change is requested or performed here.
- Test: new synthetic passenger provisioning, existing passenger/driver mapping, wrong-project token, owner impersonation rejection, revoke/disable behavior if approved, WebSocket identify, canonical UID preservation and Utah UID allowlist.

## Account deletion and revocation findings

- Canonical deletion is fail-closed for approval/audit history and cross-project identity mappings.
- The route now removes identity mappings, bumps canonical session version and creates an outbox for Firebase cleanup within the canonical transaction.
- Foreign keys remain restrictive; migration 0008 outbox and job rolls back pending work safely.
- Live Firebase revoke/delete operations are not confirmed and must not run.
- Public app-store deletion requires verified retention, anonymization and cross-project retry requirements that remain owner-approved policy decisions.

## Exact actions requiring approval

1. Create a disposable Firebase test identity in `tarawa-ride-web-test`.
2. Obtain and use a genuine Firebase Google-provider token for that identity.
3. Revoke or disable that disposable identity.
4. Delete that disposable identity and remove synthetic identity mappings.
5. Obtain a genuine old-project token through an authorized existing session, if available.
6. Perform live owner bootstrap and first-owner mapping.
7. Change Firebase public or Admin configuration.
8. Execute active database migrations.
9. Start the active application or cut over the production project.

## Recommendation

Proceed to a controlled browser integration on port 3001 only after Firebase authorized-origin configuration and a separate-session credential are approved. Do not create a live Firebase user or owner mapping yet. The first remaining live dependency is explicit approval for the disposable Firebase test identity and owner bootstrap evidence.
