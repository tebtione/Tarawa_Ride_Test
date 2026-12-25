# Firebase Keyless Credential Verification Report

## Successful impersonation verification

- Project: `tarawa-ride-web-test`
- Project number: `918277182333`
- Rehearsal service account: `tarawa-ride-rehearsal-auth@tarawa-ride-web-test.iam.gserviceaccount.com`
- The service account is enabled.
- The service account has `roles/firebaseauth.viewer`.
- The current owner principal has `roles/iam.serviceAccountTokenCreator` on the service account policy.
- Impersonated access-token acquisition previously exited 0.
- A read-only Firebase web app metadata request using the impersonated access context returned HTTP 200.
- No private key was generated or downloaded.

## Restricted Windows credential delivery

The restricted account `TRRehearsal` must not receive owner ADC refresh tokens or `.gcloud` configuration. A safe delivery mechanism is a short-lived impersonated access token or a Windows Workload Identity/impersonation mechanism that returns an access token to the process only.

Recommended constraints:

- Lifetime: at most 60 minutes.
- Scope: Firebase and cloud platform read-only for normal verification.
- Target project: `tarawa-ride-web-test` only.
- Target database: `127.0.0.1:5433/tarawa_ride_rehearsal_test` only.
- Process environment: no token argument in command lines or logs.
- Renewal: request a new short-lived token from an approved owner or automation identity, never by copying secrets.
- Remove token state immediately after process exit.

## Firebase Admin SDK compatibility

- Installed SDK: `firebase-admin` 14.5.1.
- `verifyIdToken(idToken, true)` requires Firebase project identification and public-key verification.
- Revocation checks additionally require Firebase user lookup permission.
- `firebaseauth.viewer` is sufficient for read-only user lookup and Firebase Auth Viewer operations, subject to API availability.
- Live Admin lookup through a credential file failed with `app/invalid-credential` because no impersonation credential file was installed; this was a delivery failure, not an IAM mutation.
- Custom-token signing remains separate and unavailable until a signer credential is established with SignBlob on a dedicated signer account.

## Minimum required permissions

Normal Google login verification:

- Firebase project public-key verification requires no custom IAM role for basic ID-token verification.
- Revoked/disabled checking requires `firebaseauth.users.get`.
- Rehearsal role assignment can use `firebaseauth.viewer` for read-only lookup.

Privileged testing only:

- Revocation testing: `firebaseauth.users.update` plus user lookup.
- Disable testing: `firebaseauth.users.update` plus lookup.
- Deletion: `firebaseauth.users.delete` plus lookup.
- Custom-token signing: SignBlob on the exact signer service account.

Deletion, revoke and custom-token signing must remain outside the ordinary rehearsal identity.

## Effective execution boundary

- TRRehearsal may receive a short-lived access token but must not receive the owner ADC file or gcloud config.
- TRRehearsal must not inherit PostgreSQL credentials for port 5432 or access original PostgreSQL data.
- Port 3001 startup remains disabled until a valid rehearsal credential and database guard are verified.
- The server's startup seeding guard now prevents `ensureSeeded()` only for exact rehearsal isolation: development mode, flag enabled, port 3001 and primary database `127.0.0.1:5433/tarawa_ride_rehearsal_test`.

## Remaining blockers

- Direct Firebase Admin impersonated lookup has not been proven with an installed credential delivery file.
- Effective service-account SignBlob capability is unverified and custom-token signing is not required for Google login.
- Revoke and refresh-token live testing require separate approved user operations and a conclusive 60-second/120-second timing window.
- Port 3001 OAuth origins remain unchanged.

## Targeted validation

- 5 targeted credential, startup-isolation and timestamp tests passed.
- TypeScript passed.
- No live Firebase user, IAM role, private key or database operation occurred.

## Final recommendation

**NO-GO for application startup and live revocation operations.**

Proceed only after a short-lived impersonated credential file or Workload Identity credential is delivered to TRRehearsal in a nonpersistent, nonlogged mechanism and Firebase Admin lookup succeeds. Google login does not require custom-token signing. Revocation testing must remain a separately approved live operation.
