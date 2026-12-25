# Firebase Sign-In Error and Isolated Credential Resolution Report

## Exact sign-in result

- A live disposable user was created once and deleted successfully.
- Password sign-in against that exact test flow returned HTTP `400` and an API error code `400`.
- The Identity Toolkit response was sanitized and did not expose a known Firebase message code.
- Known codes checked: `EMAIL_NOT_FOUND`, `INVALID_PASSWORD`, `INVALID_LOGIN_CREDENTIALS`, `OPERATION_NOT_ALLOWED`, `INVALID_API_KEY`, `API_KEY_INVALID`, `USER_DISABLED`, `UNAUTHORIZED_DOMAIN`, `INVALID_EMAIL`, and `MISSING_PASSWORD`.
- None was returned in the captured sanitized response.

## Verified root-cause evidence

- The new project is `tarawa-ride-web-test`, project number `918277182333`.
- Required Firebase APIs are enabled.
- The registered new-project web app public config has the correct project ID and API key.
- The active workspace public Firebase config remains `phat-gamma-bg33w`, so it must not be used for a new-project test.
- ADC access-token verification passed.
- ADC credential type is `authorized_user`, not a service-account signer.
- Firebase Admin custom-token creation fails with `auth/invalid-credential`: ADC cannot determine a signBlob-capable service account.
- Direct provider configuration read returned HTTP 403 PermissionDenied.
- API-key metadata read also returned HTTP 403 or service visibility 403.
- API-key restrictions could not be verified directly.
- Email/Password provider status could not be read directly.

## Most likely root cause

- Most likely: Email/Password sign-in is disabled in the Firebase project or provider configuration differs.
- Alternative: the password sign-in request used the wrong public API key or a restricted key, or password provider enablement was incomplete.
- Alternative: the synthetic password reset succeeded only after Identity Toolkit accepted the operation, but the password exchange remained generic invalid due account state or provider policy.
- Unverified: exact provider status and API-key restriction details.

The last live operation did not include a raw error message, so exact provider-disabled vs API-key-invalid cannot be claimed with certainty.

## Recommended authentication test

- Preferred test: genuine Google-provider sign-in using a disposable synthetic Google test account and Firebase project `tarawa-ride-web-test`.
- Do not weaken Google-provider verification.
- Password sign-in is not required if Google sign-in is enabled and a separately approved browser test identity is used.
- Custom tokens are not equivalent to Google-provider login and require ADC SignBlob capability.

## Isolated app credential blocker

- Current ADC is `authorized_user` and cannot sign Firebase custom tokens.
- The isolated app cannot safely start with the owner's ADC credential copied or exported.
- A separate impersonated service account or workload identity is required for Firebase Admin custom-token/signBlob operations.
- The principal has `roles/iam.serviceAccountTokenCreator` and `roles/firebaseauth.admin`; a service-account signer account exists, but current service-account policy did not confirm direct SignBlob impersonation for the active principal.

## Recommended keyless solution

- Prefer Workload Identity or service-account impersonation on a Windows execution account that is distinct from the application owner.
- Grant only `roles/firebaseauth.admin` or narrower equivalent permissions for the isolated project and `iam.serviceAccounts.signBlob` on the selected signer account.
- Restrict the service account, credential, API key and network access to `tarawa-ride-web-test` and port 5433 rehearsal data only.
- Do not copy private keys or owner ADC files into rehearsal.
- Do not grant project owner or broad administrator privileges.

## Required manual Firebase Console or gcloud steps

- Read and confirm Email/Password provider status under Authentication > Sign-in method.
- If Password sign-in is required, enable it separately. No provider change is requested or made here.
- Confirm the web app API key belongs to `tarawa-ride-web-test` and is allowed for Identity Toolkit and the intended localhost origin.
- For browser Google login, add `http://localhost:3001` and/or `http://127.0.0.1:3001` only if the Firebase/Google Console authorization policy requires it. No change is made here.
- Use a new synthetic Firebase identity after provider/key verification. No live user is created.

## Exact approval requests

1. Approve reading provider configuration and API-key restrictions through a credential with provider-config permission.
2. Approve enabling or retaining Email/Password provider only if needed.
3. Approve creation of one narrow impersonated signer credential or workload identity.
4. Approve one future live disposable Google-provider test identity.
5. Approve starting the isolated app on port 3001 after credential isolation passes.

## Cost estimate

- No projected direct cost for Firebase Auth test users or keyless ADC impersonation.
- External network/API cost is negligible for these tests.
- Any Google Cloud billing or Firebase usage cost depends on account plan and unrelated application activity; no payment configuration was changed.

## Final recommendation

- NO-GO for live password sign-in and isolated app startup under the current credential mechanism.
- Use genuine Google-provider login instead of Email/Password for the next live test.
- Resolve provider/API-key visibility and establish a narrowly scoped signer credential or impersonation mechanism before port 3001 startup.
- No live user remains, no IAM or provider change was made, and no active database or configuration was modified.
