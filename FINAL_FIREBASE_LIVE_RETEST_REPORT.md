# Final Firebase Live Retest and Keyless Credential Report

## Updated configuration verification

- Project: `tarawa-ride-web-test`
- Project number: `918277182333`
- Identity Toolkit and Secure Token APIs enabled.
- IAM Service Account Credentials API enabled.
- One registered web app was found in the new project.
- The web app public config matched the new project and contained the browser API key.
- The active workspace public Firebase config remains `phat-gamma-bg33w` and was not used.
- Port 3001 is free.
- PostgreSQL remains isolated on 5432/5433.

## Live disposable user and password sign-in

- Exactly one synthetic email/password user was created in `tarawa-ride-web-test`.
- No custom claims were assigned.
- Password sign-in HTTP status: 200.
- Email/password authentication is operational for the test.
- A genuine Firebase-issued ID token was obtained.
- New-project verification passed: UID, audience and issuer matched the new project.
- Wrong-project verifier rejected the new-project token.

## Live revocation and disabled testing

- Immediate post-revoke verifier rejection was false in the 1.5-second and 10-second windows.
- The retest was inconclusive for live revocation propagation; no raw token was retained.
- The exact UID was disabled successfully.
- Disabled-account verification returned a rejection through the Firebase verification path.
- The exact UID was deleted and verified as `auth/user-not-found`.
- No unrelated Firebase users were modified.

## Effective keyless credential findings

- Current ADC is an `authorized_user` credential and can obtain access tokens.
- ADC cannot sign Firebase custom tokens: custom signer availability is `auth/invalid-credential` / SignBlob unavailable.
- Effective project roles include `roles/firebaseauth.admin`, `roles/iam.serviceAccountTokenCreator`, and owner role.
- One service account exists in the new project.
- Direct service-account policy showed no confirmed impersonation grant for the current principal beyond project-level role inheritance.
- Firebase custom-token signing is not necessary for Google-provider browser login. Google sign-in directly yields an ID token and should be used instead.
- Custom-token signing remains necessary only for server-generated custom authentication flows.

## Recommended restricted credential

- Prefer ADC through service-account impersonation or Workload Identity for TRRehearsal.
- Use a dedicated rehearsal service account, no private key, and only project-scoped Firebase Auth lookup/disable/revoke permissions.
- Custom-token signing and deletion privileges should remain separate and disabled unless explicitly required.
- The existing Firebase Admin service account may be an impersonation candidate, but direct effective SignBlob/impersonation permission must be verified before use.

## Required manual steps before isolated app startup

- Grant only the narrowly approved impersonation role for TRRehearsal or the dedicated rehearsal identity.
- If custom tokens are required, grant `iam.serviceAccounts.signBlob` on the dedicated signer service account.
- Configure `http://localhost:3001` and `http://127.0.0.1:3001` as OAuth authorized origins only if approved.
- Configure the isolated app with new-project public config and port 5433 database URLs.
- Use a separate random session secret and test-only payment settings.
- Do not copy owner ADC or private keys into rehearsal.

## Test and cleanup summary

- TypeScript passed.
- Build passed.
- 52 tests passed, 1 database migration suite skipped, 0 failed.
- No application was started on port 3001.
- Temporary scripts and UID reference were removed.
- Active database and Firebase configuration were unchanged.

## Remaining blockers

- Live revoke propagation remains inconclusive for the password-issued token path.
- Google-provider browser sign-in and owner mapping remain unperformed.
- Isolated service-account impersonation effectiveness remains unverified.
- OAuth authorized origins remain unchanged.

## Final recommendation

**Conditional GO for genuine Google-provider browser login on port 3001 only after approved OAuth origin configuration and isolated rehearsal credentials are established.**

No active database migration, Firebase cutover, owner mapping or IAM/OAuth change is recommended or approved yet.
