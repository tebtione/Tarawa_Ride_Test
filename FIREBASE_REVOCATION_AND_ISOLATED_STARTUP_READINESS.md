# Firebase Revocation and Isolated Startup Readiness

## Targeted live revocation result

- Project: `tarawa-ride-web-test`
- Project number: `918277182333`
- One disposable synthetic identity was created and had no custom claims.
- Email/password sign-in returned HTTP 200.
- New-project ID token verification passed before revocation.
- Wrong-project ID token rejection passed.
- Password sign-in `auth_time` and `iat`: `1797966715`.
- Firebase `tokensValidAfterTime` was not returned in the user metadata response.
- `tokensValidAfterTime - iat` could not be calculated.
- Refresh tokens were revoked with `revokeRefreshTokens` for the exact UID.
- Revocation polling ran for approximately 126 seconds with 5-second intervals after an initial 500 ms check.
- Original ID token still passed `verifyIdToken(idToken, true)` for the full polling window.
- No `auth/id-token-revoked` error was observed; result: inconclusive, not a security failure.
- Refresh-token exchange remained accepted; result: inconclusive and not evidence of successful or failed revocation.
- The exact UID was disabled and verify-with-revocation then rejected the account; disabled-account rejection passed.
- The exact UID was deleted and verified absent as `auth/user-not-found`.
- UID fingerprint: `673920d43bae7e5aa842da0a39e4950de163ace3ca99247f293f3860f7873258`

## Exact cause of the previous inconclusive result

The earlier test provided insufficient timestamp separation and disabled the account immediately after revocation, which could mask revocation rejection. The new test separated issuance and revoke operations and polled for approximately 126 seconds. The remaining ambiguity is not a confirmed security failure: no Firebase `tokensValidAfterTime` value was returned by the SDK user metadata, and the original ID token may have been issued before or around the same second as revocation. A more conclusive retest requires a token issued at least 60 seconds before revocation and a separate wait of at least one revocation interval.

## Custom-token signing necessity

- Google-provider browser login does not require Firebase custom-token signing.
- Firebase ID token verification uses public keys and can be performed by the server SDK against project configuration.
- Revoked/disabled checks call `verifyIdToken(token, true)` and may also use Firebase user lookup.
- Custom-token signing is required only for server-created custom authentication flows, not ordinary Google login.

## Minimum Firebase IAM permissions

Ordinary isolated authentication verification:
- Token verification can use Firebase Admin SDK credentials already configured; it does not require a new custom role in Google Cloud for basic public-key verification.
- Revoked/disabled checks require Firebase user lookup and project access, typically represented by the Firebase Auth Admin role or a narrower equivalent if available.
- `firebaseauth.users.get` and `firebaseauth.users.update` are needed for disabled-account lookup/state checks.
- Deletion is separate and requires `firebaseauth.users.delete`.
- Custom-token signing requires service-account SignBlob plus a signer credential.

## Keyless credential mechanism

- ADC is currently an `authorized_user` credential, not a service-account credential.
- ADC can obtain access tokens but could not sign custom tokens.
- Existing project roles include `roles/firebaseauth.admin`, `roles/iam.serviceAccountTokenCreator`, and owner role.
- One existing service account is present, but direct effective impersonation/SignBlob permission was not proven.
- Recommended design: a dedicated rehearsal service account, short-lived impersonated access tokens for TRRehearsal, or workload identity for Windows.
- Do not copy owner ADC refresh tokens into the rehearsal workspace.
- Do not generate private keys.
- Keep lookup/verify separate from delete/custom-token privileges.

## Manual Google Cloud setup required only if separately approved

1. Create a dedicated rehearsal service account or use an approved existing account.
2. If custom-token signing is required, grant `roles/iam.serviceAccounts.signBlob` or the minimum `iam.serviceAccounts.signBlob` permission on that exact signer account.
3. Grant the rehearsal identity only the narrow Firebase Auth lookup and update permissions needed for verify/disable testing.
4. Do not grant project owner, service account key creation or broad delete permissions.
5. If TRRehearsal should impersonate the service account, grant `roles/iam.serviceAccountTokenCreator` to TRRehearesal's dedicated identity on the rehearsal service account, then verify impersonation.
6. Use short-lived access tokens and a bounded credential lifetime.

## Isolated app startup readiness

- Port 3001 is free.
- Port 5432 is the original PostgreSQL service; port 5433 is isolated rehearsal.
- The app must use only `127.0.0.1:5433`, `tarawa-ride-web-test`, a separate random session secret and test-only payment settings.
- No application process was started.
- OAuth settings remain unchanged.
- localhost:3001 and 127.0.0.1:3001 origin entries are manual prerequisites only if browser OAuth policy requires them.

## Remaining blockers

- A conclusive live revocation result requires a token issued at least 60 seconds before revocation and a separate 60-120 second post-revoke test window.
- Effective service-account impersonation/SignBlob permission is unverified.
- A dedicated TRRehearsal credential delivery mechanism is not approved or implemented.
- OAuth authorized origins remain unchanged.
- Genuine Google-provider browser login remains unperformed.

## Cost estimate

- No direct cost is expected for Firebase Auth test users or short-lived local impersonation.
- No billing upgrade is needed for this workflow.
- Normal Firebase/Google Cloud usage costs are plan-dependent and were not evaluated as billing changes.

## Final recommendation

**NO-GO for app startup and cutover.**

Proceed with a genuine Google-provider browser test only after the isolated credential boundary and OAuth origins are separately approved. Live revocation testing should use a fresh disposable user, wait at least 60 seconds after issuance, revoke, then poll for 120 seconds and verify refresh-token rejection. No active database, IAM, OAuth, payment, owner or Firebase cutover action is approved by this report.
