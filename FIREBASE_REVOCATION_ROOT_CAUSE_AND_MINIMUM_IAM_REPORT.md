# Firebase Revocation Root-Cause and Minimum IAM Report

## SDK and project verification

- Installed Firebase Admin SDK: `firebase-admin` 14.5.1.
- Runtime: Node 22+ is required by the package manifest.
- Server initialization used `FIREBASE_PROJECT_ID` first and `firebase-applet-config.json` second. The live retest used the new project explicitly: `tarawa-ride-web-test`.
- Project number: `918277182333`.
- The Admin SDK instance was not initialized with emulator credentials during the live retest.

## Correct JavaScript operations

```js
await auth.revokeRefreshTokens(uid);
const user = await auth.getUser(uid);
const validAfter = user.tokensValidAfterTime;
await auth.verifyIdToken(idToken, true);
```

These operations are implemented correctly in the source.

Firebase Admin 14.5.1:

- `revokeRefreshTokens(uid)` sends `validSince` as whole UTC seconds.
- `getUser(uid)` initializes `UserRecord.tokensValidAfterTime` from `validSince` and converts it to a UTC date string.
- `verifyIdToken(idToken, true)` first verifies JWT format/signature/expiry/project, then calls `getUser(uid)` and compares `auth_time * 1000` with `tokensValidAfterTime` milliseconds.
- If `auth_time` is older than `tokensValidAfterTime`, Firebase throws `auth/id-token-revoked`.
- If `tokensValidAfterTime` is absent, the SDK does not classify the token as revoked.

## Why `tokensValidAfterTime` was unavailable in the prior test

The prior test looked at `user.tokensValidAfterTimeMillis`, which does not exist on `UserRecord`. The SDK property is `user.tokensValidAfterTime` and is a UTC date string or `undefined`.

The prior output also did not print the SDK property. It therefore could not establish whether it was absent or merely read through the wrong property name.

Additional cause: the token was minted and revoked in a tight timing window. Firebase stores revocation time in seconds, and tokens minted in the same second as revocation remain valid for one second. The retest stopped polling after 126 seconds but never established a `60-second auth_time-to-revocation separation` and did not print `tokensValidAfterTime`.

## Revocation request completion

The prior script awaited `revokeRefreshTokens(uid)`. That promise resolves only after the Identity Toolkit update request completes. Therefore the call itself was likely completed; the inconclusive result came from the verification test design, not a swallowed revoke promise.

A stronger result requires:

1. Mint the token.
2. Wait at least 60 seconds.
3. Call `revokeRefreshTokens(uid)` and await it.
4. Read `getUser(uid).tokensValidAfterTime`.
5. Compare `auth_time` and `tokensValidAfterTime`.
6. Poll `verifyIdToken(idToken, true)` for 120 seconds.
7. Separate ID-token revocation from refresh-token exchange checks.

The same-second issuance is no longer sufficient evidence of revocation because Firebase intentionally permits a one-second grace period.

## Why refresh-token exchange remained accepted

The refresh-token exchange and ID-token revocation checking are separate mechanisms.

A refresh exchange may remain accepted immediately after a revoke call until the new revocation timestamp propagates and refresh-token minting is rechecked. The live script used refresh exchange as evidence but did not isolate the exact response code or wait for the service to reject refresh exchange. It therefore cannot prove refresh-token acceptance or rejection from the prior observation alone.

## Errors that were swallowed or misclassified

The prior implementation used broad `catch {}` blocks around `verifyIdToken` and did not always print the specific error code. It therefore could not distinguish:

- `auth/id-token-revoked`
- `auth/user-disabled`
- `auth/argument-error`
- `auth/user-not-found`
- network, timeout or credential errors

A failed ID-token verification must retain sanitized error code and category. Disabled-account rejection must not be reported as revocation.

The retry loop in the report recorded `revokeReject=false` for 126 seconds but did not establish `tokensValidAfterTime` or the second comparison. That is a test-gap, not proof that revocation failed.

## Minimum Firebase IAM permissions

Normal ID-token parsing and signature verification do not require a new Firebase Admin IAM role when the SDK public-key verifier is available.

Revoked/disabled checking requires a credential able to call Firebase Auth user lookup:

- Minimum lookup permission: `firebaseauth.users.get`
- Disabled-state lookup uses the same user lookup.
- User revocation: `firebaseauth.users.update`
- User deletion: `firebaseauth.users.delete`
- Custom-token signing: `iam.serviceAccounts.signBlob` on the selected signer account.

`roles/firebaseauth.admin` includes broad user CRUD/configuration capabilities and is too broad for ordinary rehearsal authentication.

There is no evidence that the application needs custom-token signing for ordinary Google login. It verifies Google ID tokens and can revoke/disable accounts through the Firebase Auth Admin API.

## Keyless credential solution for TRRehearsal

Recommended: a dedicated rehearsal service account and short-lived impersonated credential for TRRehearsal.

Safe form:

1. Create no private key.
2. TRRehearsal impersonates the dedicated rehearsal service account using Workload Identity or approved Windows impersonation.
3. The rehearsal service account receives only the user lookup/update permissions needed for verify/disable testing.
4. Delete/revoke/custom-sign privileges remain excluded unless separately approved.
5. The credential lifetime is short and the impersonation identity is restricted to the rehearsal workspace/account.
6. The service account is project-scoped to `tarawa-ride-web-test`.
7. Do not copy the owner's ADC refresh token or credentials into rehearsal.

Custom-token signing can be separated by giving SignBlob only to a dedicated signer account that is not used for ordinary authentication verification.

## Manual configuration steps requiring approval

1. Decide whether custom tokens are required. For Google login, they are not.
2. Create a dedicated rehearsal service account with no private key.
3. Grant only required lookup/update permissions.
4. If impersonation is used, grant `iam.serviceAccountTokenCreator` only on the rehearsal service account to the approved TRRehearsal identity or Windows workload identity.
5. If custom tokens are required later, grant SignBlob only on the dedicated signer account.
6. Do not grant project owner or broad deletion permissions to TRRehearsal.

## Next retest steps

1. Create one future disposable user only after separate approval.
2. Wait at least 60 seconds after issuance before revocation.
3. Call `revokeRefreshTokens(uid)` and await it.
4. Immediately read `user.tokensValidAfterTime` and record it as an ISO UTC string.
5. Decode ID-token claims and record `auth_time` and `iat`.
6. Verify `auth_time * 1000 < Date(user.tokensValidAfterTime).getTime()`.
7. Poll `verifyIdToken(idToken, true)` for up to 120 seconds.
8. Record only `auth/id-token-revoked`, `auth/user-disabled`, success, or infrastructure error codes.
9. Check refresh-token exchange separately and classify only the returned refresh error/status.
10. Disable and delete only the exact UID, then verify `auth/user-not-found`.

No live operation is recommended in this report.
